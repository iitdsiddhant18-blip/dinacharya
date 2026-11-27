/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        sageTop: '#8FA8A3',
        sageMid: '#6B8783',
        sageBottom: '#4A6562',
        glassSurface: 'rgba(240, 245, 244, 0.78)',
        glassSubtle: 'rgba(255, 255, 255, 0.42)',
        glassSolid: '#DCE5E3',
        pinePrimary: '#0D3B37',
        pineSecondary: '#264B47',
        softMint: '#498A82',
        coralAccent: '#EA6A3B',
        amberAccent: '#F09A3E',
        inkPrimary: '#112422',
        inkSecondary: '#4F6663',
        dangerRed: '#D64545',
      },
    },
  },
  plugins: [],
};
