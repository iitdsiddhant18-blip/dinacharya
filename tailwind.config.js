/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        canvasCream: '#ECE9DD',
        canvasOliveDark: '#596152',
        canvasDeep: '#3E4539',
        cardCream: '#F4F2E8',
        cardMint: '#74B49B',
        cardOlive: '#7D8871',
        cardTaupe: '#62685B',
        cardDeep: '#484F42',
        sandPill: '#D4D0C2',
        olivePillDark: '#525A4B',
        accentOrange: '#FF5D22',
        inkPrimary: '#1A1E17',
        inkSecondary: '#4F5648',
        inkOnDark: '#F4F2E8',
        inkOnDarkMuted: '#D2D6C8',
        dangerRed: '#C94A38',
        successGreen: '#4E8E74',
      },
    },
  },
  plugins: [],
};
