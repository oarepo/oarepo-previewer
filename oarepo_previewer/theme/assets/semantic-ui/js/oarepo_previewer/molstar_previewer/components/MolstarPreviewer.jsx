// SPDX-FileCopyrightText: 2026 CESNET z.s.p.o.
// SPDX-License-Identifier: MIT

import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import sanitizeHtml from "sanitize-html";
import { Item, Message } from "semantic-ui-react";
import { i18next } from "@translations/oarepo_previewer/i18next";
import { PluginContext } from "molstar/lib/mol-plugin/context";
import { PluginSpec, DefaultPluginSpec } from "molstar/lib/mol-plugin/spec";
import { MolViewSpec } from "molstar/lib/extensions/mvs/behavior";
import {
  loadStructureFromUrl,
  loadMVSFromUrl,
} from "molstar/lib/extensions/plugin/loaders";

/**
 * Utility class for mapping file extensions to Mol* formats and determining their properties.
 * Based on https://molstar.org/docs/plugin/file-formats/ and https://molstar.org/viewer-docs/extensions/mvs/.
 */
class MolstarFormats {
  static FormatMap = {
    pdb: { formatGroup: "structure", format: "pdb", isBinary: false },
    ent: { formatGroup: "structure", format: "pdb", isBinary: false },
    pdbqt: { formatGroup: "structure", format: "pdb", isBinary: false },
    cif: { formatGroup: "structure", format: "mmcif", isBinary: false },
    bcif: { formatGroup: "structure", format: "mmcif", isBinary: true },
    mcif: { formatGroup: "structure", format: "mmcif", isBinary: false },
    mmcif: { formatGroup: "structure", format: "mmcif", isBinary: false },
    mol: { formatGroup: "structure", format: "mol", isBinary: false },
    mol2: { formatGroup: "structure", format: "mol2", isBinary: false },
    gro: { formatGroup: "structure", format: "gro", isBinary: false },
    sdf: { formatGroup: "structure", format: "sdf", isBinary: false },
    sd: { formatGroup: "structure", format: "sdf", isBinary: false },
    xyz: { formatGroup: "structure", format: "xyz", isBinary: false },
    mvsj: { formatGroup: "mvs", format: "mvsj", isBinary: false },
    mvsx: { formatGroup: "mvs", format: "mvsx", isBinary: true },
  };

  /**
   * Retrieves the appropriate format for Molstar based on the file extension.
   * @param extension lower case extension of the file (e.g., "pdb", "cif", "mvsj")
   * @returns the corresponding Molstar format or "mmcif" as a default
   */
  static getMolstarFormat(extension) {
    return MolstarFormats.FormatMap[extension]?.format || "mmcif";
  }

  /**
   * Decides whether the given file extension corresponds to a binary format.
   * @param extension lower case extension of the file (e.g., "pdb", "cif", "mvsj")
   * @returns true if the format is binary, false otherwise (defaults to false if the extension is not recognized)
   */
  static isBinaryFormat(extension) {
    return MolstarFormats.FormatMap[extension]?.isBinary ?? false;
  }

  /**
   * Decides whether the given file extension corresponds to a structure format.
   * @param extension lower case extension of the file (e.g., "pdb", "cif", "mvsj")
   * @returns true if the format is a structure format, false otherwise (defaults to false if the extension is not recognized)
   */
  static isStructureFormat(extension) {
    return MolstarFormats.FormatMap[extension]?.formatGroup === "structure";
  }

  /**
   * Decides whether the given file extension corresponds to an MVS format.
   * @param extension lower case extension of the file (e.g., "pdb", "cif", "mvsj")
   * @returns true if the format is an MVS format, false otherwise (defaults to false if the extension is not recognized)
   */
  static isMVSFormat(extension) {
    return MolstarFormats.FormatMap[extension]?.formatGroup === "mvs";
  }
}

/**
 * Extracts the file extension from a given URI.
 * @param uri uri of the file (e.g., "/records/file.pdb?param=value#section")
 * @returns extension of the file (e.g., "pdb") or null is no extension is found or the URI is not valid
 */
const getExtension = (uri) => {
  try {
    const pathname = new URL(uri, "http://localhost").pathname;
    const substrings = pathname.split(".");
    if (substrings.length > 1) {
      return substrings[substrings.length - 1].toLowerCase();
    }
  } catch (error) {
    console.error("Error occurred while parsing URI:", error);
  }
  return null;
};

/**
 * Creates a React component that initializes and renders the Mol* viewer for molecular visualization.
 * Creates the Mol* plugin without React UI not to use any dependencies of React 18, see https://molstar.org/docs/plugin/instance/#plugincontext-without-built-in-react-ui.
 */
export const MolstarPreviewer = ({ uri }) => {
  const viewerRef = useRef(null);
  const canvasRef = useRef(null);
  const pluginRef = useRef(null);
  const highLightSubscriptionRef = useRef(null);

  const [error, setError] = useState(null);
  const [tooltipLabels, setTooltipLabels] = useState([]);

  // Sanitize HTML options to allow only specific tags and attributes for tooltip labels.
  // Subset of allowed tags (only added tag is `small`) and attributes is based on the https://github.com/inveniosoftware/invenio-config/blob/2f4086ce203827dd0564a254eb5a4a7cac713132/invenio_config/default.py.
  const sanitizeOpts = {
    allowedTags: ["b", "i", "em", "strong", "br", "small"],
    allowedAttributes: {},
  };

  const cleanUpFunction = (pluginRef) => {
    if (highLightSubscriptionRef.current) {
      highLightSubscriptionRef.current.unsubscribe();
      highLightSubscriptionRef.current = null;
    }
    if (pluginRef.current) {
      try {
        pluginRef.current.dispose();
      } catch (disposeErr) {
        console.warn("Mol* dispose failed: <", disposeErr, ">!");
      }
      pluginRef.current = null;
    }
  };

  // On mount, initialize the Mol* plugin (see `pluginRef`) and load the molecular data from the provided URI.
  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      if (!uri) {
        setError(
          i18next.t("A valid file URI is required to initialize the Mol*!"),
        );
        return;
      }

      if (!viewerRef.current || !canvasRef.current) return;

      try {
        const plugin = new PluginContext({
          ...DefaultPluginSpec(),
          behaviors: [
            ...DefaultPluginSpec().behaviors,
            PluginSpec.Behavior(MolViewSpec),
          ],
        });

        pluginRef.current = plugin;

        await plugin.init();

        // Stop initialization if the component was unmounted while waiting for plugin.init(), as canvas referecene will now be null.
        if (!isMounted) {
          return;
        }

        highLightSubscriptionRef.current =
          plugin.behaviors.labels.highlight.subscribe((e) => {
            if (!isMounted) {
              return;
            }
            if (
              e &&
              e.labels &&
              e.labels.length > 0 &&
              !e.labels[0].startsWith("Unknown Entity")
            ) {
              setTooltipLabels([...e.labels]);
            } else {
              setTooltipLabels([]);
            }
          });

        if (
          !(await plugin.initViewerAsync(canvasRef.current, viewerRef.current))
        ) {
          setError(i18next.t("Failed to init Mol* WebGL Context!"));
          return;
        }

        const extension = getExtension(uri);
        if (!extension) {
          setError(i18next.t("Failed to determine file extension from URI!"));
          return;
        }

        const format = MolstarFormats.getMolstarFormat(extension);
        const isBinary = MolstarFormats.isBinaryFormat(extension);

        if (!isMounted) {
          return;
        }

        if (MolstarFormats.isStructureFormat(extension)) {
          await loadStructureFromUrl(plugin, uri, format, isBinary);
        } else if (MolstarFormats.isMVSFormat(extension)) {
          await loadMVSFromUrl(plugin, uri, format);
        } else {
          setError(`${i18next.t("Unsupported file format")}: <${extension}>!`);
        }
      } catch (err) {
        if (!isMounted) {
          return;
        }

        setError(`${i18next.t("Error while loading file")}: <${err}>!`);
        cleanUpFunction(pluginRef);
      }
    };

    init();

    return () => {
      isMounted = false;
      cleanUpFunction(pluginRef);
    };
  }, [uri]);

  // Handle async errors by rethrowing them in a sync manner.
  if (error) {
    throw new Error(error);
  }

  return (
    <div
      ref={viewerRef}
      style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
    >
      <canvas
        ref={canvasRef}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />

      {tooltipLabels.length > 0 && (
        <div
          style={{
            position: "absolute",
            bottom: "15px",
            right: "15px",
          }}
        >
          <Message floating size="tiny">
            <Item.Group divided>
              {tooltipLabels.map((label, labelIndex) => (
                <Item key={labelIndex}>
                  <Item.Content>
                    <div
                      dangerouslySetInnerHTML={{
                        __html: sanitizeHtml(label, sanitizeOpts),
                      }}
                    />
                  </Item.Content>
                </Item>
              ))}
            </Item.Group>
          </Message>
        </div>
      )}
    </div>
  );
};

MolstarPreviewer.propTypes = {
  uri: PropTypes.string.isRequired, // The URI of the molecular data file to be loaded and visualized by Mol*.
};

export default MolstarPreviewer;
