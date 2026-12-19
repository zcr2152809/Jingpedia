// Small line drawings for navigation. Text labels carry the accessible names.
const paths = {
  book: 'M12 6C9 3.7 5.8 3.1 2 3.6v15c3.8-.5 7 .1 10 2.4 3-2.3 6.2-2.9 10-2.4v-15c-3.8-.5-7 .1-10 2.4Zm0 0v15M5 7.5c1.6 0 3 .4 4.1 1M15 8.5c1.1-.6 2.5-1 4.1-1',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 16l5 5',
  sun: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 1 0 0-9ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M21 14.2A9.2 9.2 0 0 1 9.8 3 9.3 9.3 0 1 0 21 14.2Z',
  menu: 'M3 5.5h18M3 12h18M3 18.5h18',
  up: 'M12 21V3M5.5 9.5 12 3l6.5 6.5',
  copy: 'M10 13.8a4.5 4.5 0 0 0 6.6.2l3.1-3.1a4.5 4.5 0 0 0-6.3-6.4l-1.9 1.9M14 10.2A4.5 4.5 0 0 0 7.4 10l-3.1 3.1a4.5 4.5 0 0 0 6.3 6.4l1.9-1.9',
}
export function icon(name: keyof typeof paths, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}

// A landscape rising from the fold of an open book on the home page.
export const frontispiece = `<svg class="bookplate" viewBox="0 0 260 134" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
  <g stroke-width="1.25" opacity=".54">
    <circle cx="151" cy="41" r="14" fill="var(--wash)"/>
    <path d="M151 19v-6m-10 8-3-5m-5 12-5-3m33-4 3-5m5 12 5-3m-1 14h9M61 49h16m-7-5h17m102 10h20m-11-5h17"/>
    <path fill="var(--paper)" d="m84 76 36-35 10 11 6-5 22 24 15-14 9 9 5-4 30 25"/>
    <path d="m109 52 8-2 4 5 3-4 8 6m35 6 6 2 3-4"/>
  </g>
  <path fill="var(--wash)" stroke-width="1.6" d="M39 86 86 53l14 14 6-4 28 25 27-16 10 5 13-6 36 17-86 22Z"/>
  <g stroke-width="1.2">
    <path d="m73 62 10-2 4 6 4-3 11 8m-16-18-5 5m53 30 7 1m-25-12 22 15"/>
    <path d="m48 89 15-12 10 4 10-5 16 8 10-1 15 8m24-2 14-7 22 4 7-6 15 2"/>
    <path d="M85 34q5 0 8 4 2-5 8-6m-30-5q4 0 6 3 2-4 6-4"/>
  </g>
  <g stroke-width="1.75" fill="var(--paper)">
    <path fill="var(--wash)" d="M31 91 18 109q62-8 104 11h16q42-19 104-11l-13-18"/>
    <path d="M39 86 26 104q62-7 104 14 42-21 104-14l-13-18"/>
    <path d="M130 116q-32-23-97-17l13-20q56-3 84 18 28-21 84-18l13 20q-65-6-97 17Zm0 0V97"/>
  </g>
  <path opacity=".58" stroke-width="1.15" d="M51 85q41-1 69 13M47 91q28-1 46 5m116-11q-41-1-69 13m73-7q-28-1-46 5"/>
</svg>`
