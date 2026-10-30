<script setup lang="ts">
const ticks = Array.from({ length: 48 }, (_, index) => index)
const barcodeBars = Array.from({ length: 38 }, (_, index) => index)
const rulerTicks = Array.from({ length: 13 }, (_, index) => index)
</script>

<template>
  <svg
    class="hangar-schematic"
    viewBox="0 0 480 480"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <pattern id="hs-dot-grid" width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="1.4" cy="1.4" r="1.1" class="hs-dot" />
      </pattern>
      <pattern id="hs-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="8" class="hs-hatch-line" />
      </pattern>
    </defs>

    <g class="hs-rings">
      <circle cx="252" cy="242" r="196" class="hs-ring" />
      <circle cx="252" cy="242" r="158" class="hs-ring hs-ring--dense" />
      <circle cx="252" cy="242" r="112" class="hs-ring hs-ring--solid" />
      <path d="M32 242h34M438 242h-34M252 28v34M252 422v-34" class="hs-cross" />
      <path d="M88 78l-24 24M416 78l24 24M88 406l-24-24M416 406l24-24" class="hs-cross" />
    </g>

    <g class="hs-ticks">
      <line
        v-for="tick in ticks"
        :key="tick"
        x1="252"
        :y1="34"
        x2="252"
        :y2="tick % 4 === 0 ? 50 : 42"
        :class="{ 'hs-tick--major': tick % 4 === 0 }"
        :transform="`rotate(${tick * 7.5} 252 242)`"
      />
    </g>

    <!-- Quiet technical field: no object, only barcode / hatch / dot / line work. -->
    <rect x="40" y="54" width="100" height="70" fill="url(#hs-dot-grid)" opacity="0.42" />
    <rect x="306" y="286" width="86" height="66" fill="url(#hs-dot-grid)" opacity="0.32" />
    <rect x="238" y="336" width="126" height="40" fill="url(#hs-hatch)" opacity="0.4" />
    <rect x="228" y="152" width="48" height="32" fill="url(#hs-hatch)" opacity="0.28" />

    <rect x="96" y="122" width="312" height="252" rx="6" class="hs-frame" />
    <path d="M96 122h18M96 122v18M390 122h18M408 122v18M96 356h18M96 356v-18M390 356h18M408 356v-18" class="hs-corner" />

    <g class="hs-geometry">
      <path d="M96 242h70M338 242h70" class="hs-axis" />
      <path d="M252 122v42M252 330v44" class="hs-axis" />
      <path d="M112 242h28M340 242h28" class="hs-ticks-inline" />
      <circle cx="252" cy="242" r="62" class="hs-target" />
      <circle cx="252" cy="242" r="3.5" class="hs-target-dot" />
      <path d="M160 142v26M160 142h18M344 142v26M344 142h-18" class="hs-corner" />
      <path d="M160 356v-26M160 356h18M344 356v-26M344 356h-18" class="hs-corner" />
    </g>

    <g class="hs-ruler">
      <path d="M78 140v216" />
      <line
        v-for="tick in rulerTicks"
        :key="tick"
        x1="78"
        :y1="148 + tick * 16"
        :x2="tick % 3 === 0 ? 88 : 83"
        :y2="148 + tick * 16"
      />
    </g>

    <g class="hs-barcode">
      <rect
        v-for="bar in barcodeBars"
        :key="bar"
        :x="196 + bar * 3"
        :y="70"
        :width="bar % 4 === 0 ? 2 : 1"
        :height="bar % 5 === 0 ? 16 : 11"
      />
      <text x="196" y="60" class="hs-micro">0x4F / SURFACE ID</text>
    </g>

    <g class="hs-dimension">
      <path d="M96 392h312" />
      <path d="M96 384v16M408 384v16M252 384v16" />
      <text x="96" y="410" class="hs-micro">WIDTH / 312</text>
      <path d="M424 122v252" />
      <path d="M416 122h16M416 242h16M416 374h16" />
      <text x="430" y="244" class="hs-micro" transform="rotate(-90 430 244)">HEIGHT / 252</text>
    </g>

    <text x="40" y="44" class="hs-micro">SURFACE DETAIL / RX-00</text>
    <text x="348" y="44" class="hs-micro">SCALE 1:12 / LOCAL</text>
    <text x="40" y="188" class="hs-index">01</text>
    <text x="42" y="454" class="hs-micro">WHITE ARMOR / EXPLODED SET</text>
    <text x="348" y="454" class="hs-micro">FRAME / LIGHT</text>

    <g class="hs-annotations">
      <path d="M160 294h-26v-34" class="hs-annotation-line" />
      <circle cx="160" cy="294" r="3" class="hs-node" />
      <text x="108" y="252" class="hs-micro">PLATE / A</text>
      <path d="M370 342h26v-38" class="hs-annotation-line" />
      <circle cx="370" cy="342" r="3" class="hs-node" />
      <text x="360" y="296" class="hs-micro">TOLERANCE 0.02</text>
    </g>
  </svg>
</template>

<style scoped>
.hangar-schematic {
  display: block;
  width: 100%;
  height: 100%;
  filter:
    drop-shadow(0 2px 2px rgb(var(--hg-shadow-rgb) / 5%))
    drop-shadow(0 18px 28px rgb(var(--hg-shadow-rgb) / 9%));
}

.hs-ring {
  stroke: rgb(var(--hg-ink-rgb) / 24%);
  stroke-width: 1;
  stroke-dasharray: 2 8;
}

.hs-ring--dense {
  stroke: rgb(var(--hg-ink-rgb) / 16%);
  stroke-dasharray: 1 6;
}

.hs-ring--solid {
  stroke: rgb(var(--hg-ink-rgb) / 14%);
  stroke-dasharray: none;
}

.hs-cross,
.hs-corner,
.hs-ruler line,
.hs-dimension path,
.hs-axis,
.hs-ticks-inline {
  stroke: rgb(var(--hg-ink-rgb) / 24%);
  stroke-width: 1;
}

.hs-ticks line {
  stroke: rgb(var(--hg-ink-rgb) / 22%);
  stroke-width: 1;
}

.hs-ticks line.hs-tick--major {
  stroke: rgb(var(--hg-ink-rgb) / 40%);
  stroke-width: 1.3;
}

.hs-dot {
  fill: var(--hg-ink);
}

.hs-hatch-line {
  stroke: var(--hg-ink);
  stroke-width: 1;
}

.hs-frame {
  fill: none;
  stroke: rgb(var(--hg-ink-rgb) / 18%);
  stroke-width: 1;
}

.hs-axis {
  stroke: rgb(var(--hg-ink-rgb) / 22%);
}

.hs-target {
  fill: none;
  stroke: rgb(var(--hg-ink-rgb) / 18%);
  stroke-width: 1;
}

.hs-target-dot {
  fill: var(--hg-ink);
  opacity: 0.62;
}

.hs-ruler path {
  stroke: rgb(var(--hg-ink-rgb) / 30%);
  stroke-width: 1;
}

.hs-barcode rect {
  fill: var(--hg-ink);
  opacity: 0.42;
}

.hs-annotation-line {
  stroke: rgb(var(--hg-ink-rgb) / 22%);
  stroke-width: 1;
}

.hs-node {
  fill: var(--hg-paper);
  stroke: rgb(var(--hg-ink-rgb) / 45%);
  stroke-width: 1.2;
}

.hs-index {
  fill: none;
  stroke: rgb(var(--hg-ink-rgb) / 24%);
  stroke-width: 1.5;
  font-family: var(--font-display);
  font-size: 96px;
  font-weight: 700;
  letter-spacing: -0.08em;
}

.hs-micro {
  fill: rgb(var(--hg-ink-rgb) / 48%);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.14em;
}
</style>
