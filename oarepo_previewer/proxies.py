# SPDX-FileCopyrightText: 2026 CESNET z.s.p.o
# SPDX-License-Identifier: MIT

"""Helper proxies to access the extension state."""

from __future__ import annotations

from flask import current_app
from werkzeug.local import LocalProxy

current_oarepo_previewer = LocalProxy(lambda: current_app.extensions["oarepo-previewer"])
"""Proxy to the current :class:`oarepo_previewer.ext.OARepoPreviewerExt`."""
