# SPDX-FileCopyrightText: 2026 CESNET z.s.p.o
# SPDX-License-Identifier: MIT

"""Package configuration."""

from __future__ import annotations

OAREPO_PREVIEWER_ENABLED = [
    "mol",
]
"""Contrib previewers to register into invenio-previewer's ``PREVIEWER_PREFERENCE``.

Names must match entry points in the ``invenio_previewer.previewers`` group.
Set to an empty list to leave ``PREVIEWER_PREFERENCE`` untouched.
"""

OAREPO_PREVIEWER_MOL_MAX_FILE_SIZE_BYTES = 200 * 1024 * 1024
"""Maximum file size in bytes for Mol* files to be previewed."""
