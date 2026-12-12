<!-- Obsidian Prism © 2026 RMvdesi. SPDX-License-Identifier: GPL-3.0-only. 2026-12-02 Ritel.SI browser integration. Original orbital geometry from workbench/app.js. -->
<template>
      <div class="ag-v2-orbital-backdrop" data-orbital-geometry="true" aria-hidden="true">
        <svg class="ag-v2-orbital-svg" viewBox="0 0 760 280" fill="none" preserveAspectRatio="none">
          <ellipse class="ag-v2-orbit-arc is-primary" cx="468" cy="136" rx="348" ry="118" transform="rotate(-10 468 136)" />
          <ellipse class="ag-v2-orbit-arc is-dashed" cx="468" cy="136" rx="252" ry="82" transform="rotate(-10 468 136)" />
          <g class="ag-v2-orbit-reticle" transform="translate(466 36)">
            <path d="M-4 0H4M0 -4V4" />
          </g>
          <g class="ag-v2-orbit-reticle" transform="translate(216 184)">
            <path d="M-3.5 0H3.5M0 -3.5V3.5" />
          </g>
          <g class="ag-v2-orbit-reticle" transform="translate(698 92)">
            <path d="M-3.5 0H3.5M0 -3.5V3.5" />
          </g>
          <circle class="ag-v2-orbit-node is-cobalt" cx="634" cy="54" r="2.2" />
          <circle class="ag-v2-orbit-node is-iris" cx="308" cy="64" r="1.8" />
          <circle class="ag-v2-orbit-node is-amber" cx="566" cy="212" r="1.8" />
        </svg>
      </div>
</template>
