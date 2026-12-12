'use strict';
// The colour schemes Slate offers in Settings. Each one has a dark AND a light
// mode, and this file is the only place their colours are written down:
// `npm run themes` turns it into public/themes.css (one block per scheme and
// mode) plus public/themes.json (what the Settings page draws its previews
// from), and copies themes.css into the copilot so both apps match.
//
// Where they come from. Aurora is Slate's own (the design Will picked). The
// rest are taken from Monkeytype's themes (github.com/monkeytypegame/monkeytype,
// frontend/src/ts/constants/themes.ts), chosen because Monkeytype ships them
// as genuine dark/light PAIRS: serika dark/serika, rose pine/rose pine dawn,
// nord/nord light, gruvbox dark/gruvbox light. Catppuccin is the exception —
// Monkeytype only has the dark flavour (Mocha), so its light mode is
// Catppuccin's own Latte palette.
//
// Monkeytype is a typing test: it only ever draws one line of text, one accent
// and an error colour. Slate needs more (secondary text, a second accent for
// "saved"/"done", a warm colour for due dates, a four-stop glow), so those
// come from each scheme's own wider family palette, never invented. Two of
// Monkeytype's light themes use an accent as the TEXT colour (nord light's
// teal reads at about 2:1), which is fine for typing one line and unreadable
// for an essay, so those take their family's real text colour instead. The
// build step checks every pairing and nudges anything below the line.
//
// Fields per mode:
//   bg      [top, bottom] of the page
//   text    body text;  text2 secondary;  text3 labels (all contrast-checked)
//   accent  the main flat accent;  accent2 "saved / done / connected"
//   warm    due dates;  danger  mistakes and destructive buttons
//   grad    four stops for the glowing buttons. Their labels are white or a
//           deep shade, whichever reads better; `label: 'light'` keeps them
//           white (Aurora's look) and deepens the stops instead
//   soft    the gradient used on big serif headline words
//   glow    three colours for the soft light behind everything, + glowAlpha

module.exports = [
  {
    id: 'aurora',
    name: 'Aurora',
    source: 'Slate',
    blurb: 'Violet, pink and orange light on a night sky. The look Slate was built in.',
    dark: {
      bg: ['#0B0A14', '#100E1E'],
      text: '#F4F2FF', text2: '#B6B1CC', text3: '#8D88A6',
      accent: '#A78BFA', accent2: '#22D3EE', warm: '#FB923C', danger: '#FB7185',
      grad: ['#8B5CF6', '#D946EF', '#EC4899', '#FB923C'], label: 'light',
      soft: ['#A78BFA', '#F472B6', '#FDBA74'],
      glow: ['#7C3AED', '#DB2777', '#22D3EE'], glowAlpha: [0.34, 0.20, 0.13],
    },
    light: {
      bg: ['#F7F4FB', '#EFEAF7'],
      text: '#1C1830', text2: '#4E4867', text3: '#6B6585',
      accent: '#7C3AED', accent2: '#0891B2', warm: '#EA580C', danger: '#E11D48',
      grad: ['#8B5CF6', '#D946EF', '#EC4899', '#FB923C'], label: 'light',
      soft: ['#7C3AED', '#DB2777', '#EA580C'],
      glow: ['#8B5CF6', '#EC4899', '#22D3EE'], glowAlpha: [0.22, 0.14, 0.12],
    },
  },
  {
    id: 'serika',
    name: 'Serika',
    source: 'Monkeytype: serika dark / serika',
    blurb: 'Monkeytype’s own look: warm charcoal and golden yellow.',
    dark: {
      bg: ['#323437', '#2C2E31'],
      text: '#D1D0C5', text2: '#A9A89F', text3: '#646669',
      accent: '#E2B714', accent2: '#D1D0C5', warm: '#E2B714', danger: '#CA4754',
      grad: ['#D4A90E', '#E2B714', '#ECC43A', '#F2D064'],
      soft: ['#E2B714', '#F0CD55'],
      glow: ['#E2B714', '#B08D12', '#D1D0C5'], glowAlpha: [0.15, 0.10, 0.05],
    },
    light: {
      bg: ['#E1E1E3', '#D8D9DD'],
      text: '#323437', text2: '#4E5054', text3: '#AAAEB3',
      accent: '#E2B714', accent2: '#646669', warm: '#C79A00', danger: '#DA3333',
      grad: ['#D4A90E', '#E2B714', '#ECC43A', '#F2D064'],
      soft: ['#E2B714', '#C79A00'],
      glow: ['#E2B714', '#F2D064', '#AAAEB3'], glowAlpha: [0.30, 0.18, 0.22],
    },
  },
  {
    id: 'rose-pine',
    name: 'Rosé Pine',
    source: 'Monkeytype: rose pine / rose pine dawn',
    blurb: 'Soft foam, iris and rose on deep purple, with a warm dawn for daytime.',
    dark: {
      bg: ['#1F1D27', '#191724'],
      text: '#E0DEF4', text2: '#908CAA', text3: '#6E6A86',
      accent: '#9CCFD8', accent2: '#C4A7E7', warm: '#F6C177', danger: '#EB6F92',
      grad: ['#9CCFD8', '#C4A7E7', '#EBBCBA', '#F6C177'],
      soft: ['#9CCFD8', '#C4A7E7', '#EBBCBA'],
      glow: ['#C4A7E7', '#EB6F92', '#9CCFD8'], glowAlpha: [0.24, 0.14, 0.12],
    },
    light: {
      bg: ['#FAF4ED', '#F2E9E1'],
      text: '#575279', text2: '#797593', text3: '#9893A5',
      accent: '#56949F', accent2: '#907AA9', warm: '#EA9D34', danger: '#B4637A',
      grad: ['#286983', '#56949F', '#907AA9', '#B4637A'],
      soft: ['#286983', '#907AA9', '#B4637A'],
      glow: ['#907AA9', '#D7827E', '#56949F'], glowAlpha: [0.18, 0.16, 0.14],
    },
  },
  {
    id: 'catppuccin',
    name: 'Catppuccin',
    source: 'Monkeytype: catppuccin (Mocha) · light is Catppuccin Latte',
    blurb: 'Cosy pastels: mauve, pink and peach on Mocha, and Latte for the day.',
    dark: {
      bg: ['#1E1E2E', '#181825'],
      text: '#CDD6F4', text2: '#A6ADC8', text3: '#9399B2',
      accent: '#CBA6F7', accent2: '#89DCEB', warm: '#FAB387', danger: '#F38BA8',
      grad: ['#CBA6F7', '#F5C2E7', '#FAB387', '#F9E2AF'],
      soft: ['#CBA6F7', '#F5C2E7', '#FAB387'],
      glow: ['#CBA6F7', '#F5C2E7', '#89DCEB'], glowAlpha: [0.22, 0.12, 0.10],
    },
    light: {
      bg: ['#EFF1F5', '#E6E9EF'],
      text: '#4C4F69', text2: '#5C5F77', text3: '#6C6F85',
      accent: '#8839EF', accent2: '#04A5E5', warm: '#FE640B', danger: '#D20F39',
      grad: ['#8839EF', '#EA76CB', '#FE640B', '#DF8E1D'],
      soft: ['#8839EF', '#EA76CB', '#FE640B'],
      glow: ['#8839EF', '#EA76CB', '#04A5E5'], glowAlpha: [0.16, 0.12, 0.10],
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    source: 'Monkeytype: nord / nord light',
    blurb: 'Cool arctic blues and frost. Calm and easy on the eyes.',
    dark: {
      bg: ['#242933', '#2A303B'],
      text: '#D8DEE9', text2: '#B2BACA', text3: '#929AAA',
      accent: '#88C0D0', accent2: '#A3BE8C', warm: '#D08770', danger: '#BF616A',
      grad: ['#8FBCBB', '#88C0D0', '#81A1C1', '#B48EAD'],
      soft: ['#8FBCBB', '#88C0D0', '#B48EAD'],
      glow: ['#5E81AC', '#B48EAD', '#88C0D0'], glowAlpha: [0.26, 0.12, 0.12],
    },
    light: {
      bg: ['#ECEFF4', '#E5E9F0'],
      text: '#2E3440', text2: '#4C566A', text3: '#6A7791',
      accent: '#5E81AC', accent2: '#A3BE8C', warm: '#D08770', danger: '#BF616A',
      grad: ['#8FBCBB', '#88C0D0', '#81A1C1', '#B48EAD'],
      soft: ['#5E81AC', '#8FBCBB', '#B48EAD'],
      glow: ['#88C0D0', '#B48EAD', '#81A1C1'], glowAlpha: [0.26, 0.12, 0.18],
    },
  },
  {
    id: 'gruvbox',
    name: 'Gruvbox',
    source: 'Monkeytype: gruvbox dark / gruvbox light',
    blurb: 'Retro and warm: amber and orange on earthy brown, cream paper in light mode.',
    dark: {
      bg: ['#282828', '#1D2021'],
      text: '#EBDBB2', text2: '#BDAE93', text3: '#A89984',
      accent: '#D79921', accent2: '#8EC07C', warm: '#FE8019', danger: '#FB4934',
      grad: ['#FABD2F', '#D79921', '#FE8019', '#FB4934'],
      soft: ['#FABD2F', '#FE8019'],
      glow: ['#D79921', '#FE8019', '#8EC07C'], glowAlpha: [0.18, 0.10, 0.07],
    },
    light: {
      bg: ['#FBF1C7', '#F2E5BC'],
      text: '#3C3836', text2: '#504945', text3: '#7C6F64',
      accent: '#689D6A', accent2: '#427B58', warm: '#D65D0E', danger: '#CC241D',
      grad: ['#427B58', '#79740E', '#B57614', '#AF3A03'],
      soft: ['#427B58', '#B57614', '#AF3A03'],
      glow: ['#D79921', '#689D6A', '#D65D0E'], glowAlpha: [0.20, 0.16, 0.10],
    },
  },
];
