<script setup lang="ts">
import RitelLockup from '@/design/console/RitelLockup.vue'

interface Line {
  label: string
  value: string
  note?: string
}

defineProps<{
  title: string
  time: string
  dateTime?: string
  fields: Line[]
  charges: Line[]
  breakdown: string
  total: Line
  reference: string
}>()
</script>
<template>
  <div class="paper-feed">
    <div class="paper-clip">
      <article class="slip" :aria-label="title">
        <header>
          <RitelLockup compact class="signature" />
          <h2>{{ title }}</h2>
        </header>
        <time :datetime="dateTime">{{ time }}</time>
        <dl>
          <div v-for="field in fields" :key="field.label">
            <dt>{{ field.label }}</dt>
            <dd>{{ field.value }}<small v-if="field.note">{{ field.note }}</small></dd>
          </div>
        </dl>
        <section v-if="charges.length">
          <small>{{ breakdown }}</small>
          <dl>
            <div v-for="item in charges" :key="item.label">
              <dt>
                {{ item.label }}<small v-if="item.note">{{ item.note }}</small>
              </dt>
              <dd>{{ item.value }}</dd>
            </div>
          </dl>
        </section>
        <footer>
          <div>
            <b>{{ total.label }}</b><strong>{{ total.value }}</strong>
          </div>
          <span class="stamp" aria-hidden="true"><slot name="stamp"><RitelLockup compact /></slot></span>
        </footer>
        <div class="ticket-no">{{ reference }}</div>
      </article>
    </div>
  </div>
</template>
<style scoped>
.paper-feed {
  position: relative;
  --receipt-ease: var(--ag-ease-out, cubic-bezier(0.16, 1, 0.3, 1));
}
.paper-clip {
  overflow: hidden;
}
dialog .paper-feed::before,
dialog .paper-feed::after {
  position: absolute;
  content: '';
  pointer-events: none;
}
dialog .paper-feed::before {
  inset: -7px -7px auto;
  height: 20px;
  border-radius: 12px;
  background: #0e1013;
  box-shadow:
    inset 0 3px 0 #414246,
    inset 0 4px 0 #6b6e73,
    inset 0 -3px 0 #383a40,
    inset 0 9px 4px #020307,
    0 1px 1px #0006;
}
dialog .paper-feed::after {
  inset: -4px 8px auto;
  height: 1px;
  z-index: 1;
  background: linear-gradient(90deg, transparent, #7bb7ff, #aff9f0, #cabaff, #f7d5ad, transparent);
}
dialog .paper-clip {
  position: relative;
  padding-top: 2px;
}
dialog .paper-clip::after {
  position: absolute;
  inset: 2px 0 auto;
  z-index: 1;
  height: 18px;
  content: '';
  background: linear-gradient(#130d054d, transparent);
  pointer-events: none;
}
.slip {
  color-scheme: light;
  background: linear-gradient(100deg, #e8e4d9, #f9f6ed 16%, #f4f0e7 85%, #eae6db);
  color: #2c2b24;
  box-shadow: inset 0 10px 15px -13px #0009;
  padding: 23px clamp(18px, 2.4vw, 30px) 26px;
  mask:
    linear-gradient(black 0 0) 0 0/100% calc(100% - 6px) no-repeat,
    conic-gradient(from -45deg at bottom, black 90deg, transparent 0) left bottom/12px 6px repeat-x;
  font: 13px/1.5 var(--sans);
}
.slip header,
.slip dl > div,
.slip footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.slip .signature {
  width: 38px;
}
.slip h2 {
  font: 600 18px var(--serif);
  margin: 0;
}
.slip time,
.slip small {
  display: block;
  color: #6b665d;
  font: 11px/1.65 var(--ritel-ui, var(--sans));
  font-variant-numeric: lining-nums tabular-nums;
}
.slip time {
  margin: 12px 0 14px;
}
.slip dl {
  display: grid;
  gap: 10px;
  margin: 0;
}
.slip > dl,
.slip section,
.slip footer {
  padding: 17px 0;
  border-top: 1px dashed #aaa394;
}
.slip dd {
  font: 500 12px var(--ritel-ui, var(--sans));
  font-variant-numeric: lining-nums tabular-nums;
  min-width: 0;
  margin: 0;
  text-align: right;
  overflow-wrap: anywhere;
}
.slip dt {
  color: #504d44;
  min-width: min-content;
  max-width: 48%;
}
.slip section dl {
  margin-top: 12px;
}
.slip footer strong {
  display: block;
  font: 500 30px/1.3 var(--ritel-display, Georgia, serif);
  letter-spacing: 0;
  font-variant-numeric: lining-nums proportional-nums;
  overflow-wrap: anywhere;
}
.stamp {
  color: #b4462a;
  border: 3px double currentColor;
  width: 62px;
  aspect-ratio: 1;
  display: grid;
  place-content: center;
  gap: 2px;
  text-align: center;
  border-radius: 50%;
  transform: rotate(-12deg);
  font: 9px var(--mono);
  flex-shrink: 0;
}
.stamp :slotted(b) {
  font: 600 12px var(--sans);
  border-block: 1px solid currentColor;
}
.ticket-no {
  overflow-wrap: anywhere;
  text-align: center;
  letter-spacing: 0;
  border-top: 1px dashed #aaa394;
  padding-top: 15px;
  font: 11px var(--mono);
}
.slip footer {
  padding-inline-end: 7px;
  flex-wrap: wrap;
}
@media (max-width: 420px) {
  .slip footer strong {
    font-size: 24px;
  }
}
@media (max-width: 350px) {
  .slip footer strong {
    font-size: 22px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  :global(dialog[data-modal='receipt'][data-print]::backdrop) {
    transition: opacity 180ms var(--ag-ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  :global(dialog[data-modal='receipt'][data-print='retract']::backdrop),
  :global(dialog[data-modal='receipt'][data-print='feed']::backdrop) {
    opacity: 0;
  }
  :global(dialog[data-modal='receipt'][data-print] .receipt-link) {
    transition: opacity 130ms var(--ag-ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  :global(dialog[data-modal='receipt'][data-print='issued'] .receipt-link) {
    transition-delay: 115ms;
  }
  :global(dialog[data-modal='receipt'][data-print='feed'] .receipt-link),
  :global(dialog[data-modal='receipt'][data-print='retract'] .receipt-link) {
    opacity: 0;
  }
  dialog[data-print='issued'] .paper-feed {
    transition:
      transform 240ms var(--receipt-ease),
      opacity 130ms var(--receipt-ease);
  }
  dialog[data-print='issued'] .slip {
    transition: transform 360ms cubic-bezier(0.32, 0.72, 0, 1);
  }
  dialog[data-print='issued'] .stamp {
    transition:
      transform 190ms var(--ag-ease-spring, cubic-bezier(0.34, 1.4, 0.64, 1)) 160ms,
      opacity 80ms var(--receipt-ease) 160ms;
  }
  dialog[data-print='feed'] .stamp {
    transform: translate3d(3px, -4px, 0) scale(1.4) rotate(-4deg);
    opacity: 0;
  }
  dialog[data-print='retract'] .slip {
    transition: transform 220ms var(--ag-ease-standard, cubic-bezier(0.2, 0, 0, 1));
  }
  dialog[data-print='retract'] .paper-feed {
    transition:
      transform 220ms var(--receipt-ease),
      opacity 140ms var(--receipt-ease) 80ms;
  }
  dialog:is([data-print='feed'], [data-print='retract']) .paper-feed {
    transform: translate3d(var(--feed-x, 0px), var(--feed-y, 0px), 0) scale(0.97);
    opacity: 0;
  }
  dialog:is([data-print='feed'], [data-print='retract']) .slip {
    transform: translate3d(0, -100%, 0);
  }
  [data-motion='false'] .paper-feed,
  [data-motion='false'] .paper-feed .slip,
  [data-motion='false'] .paper-feed .stamp {
    opacity: 1 !important;
    transition: none !important;
  }
}
</style>
