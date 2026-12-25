// Starting menu, used only the first time the database is created.
// After that, everything is edited from /admin.
import { DEFAULT_SECTIONS } from '../src/content.js';
const u = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop`;

export const SEED_PRODUCTS = [
  {
    id: 'classic', name: 'Classic Chocolate Chip', section: 'cookies', tag: 'Signature',
    description: 'Brown-sugar dough, a soft and chewy middle, and puddles of dark chocolate.',
    image: u('1719384980808-0f3b833a2468'),
    image_alt: 'A thick, golden chocolate chip cookie with large melted chocolate chunks on parchment',
  },
  {
    id: 'double', name: 'Double Chocolate', section: 'cookies',
    description: 'A deep cocoa dough folded with chocolate chunks — fudgy, rich and barely set.',
    image: u('1519682214708-973477a2529a'),
    image_alt: 'A dark double chocolate cookie with a bite taken out, showing its fudgy centre',
  },
  {
    id: 'red-velvet', name: 'Red Velvet', section: 'cookies',
    description: 'Soft, cocoa-kissed and blushing, with creamy white chocolate in every bite.',
    image: u('1673412810103-27c233f77da6'),
    image_alt: 'Red velvet cookies studded with white chocolate cooling on a wire rack',
  },
  {
    id: 'cookies-cream', name: 'Cookies & Cream', section: 'cookies',
    description: 'Vanilla dough, white chocolate and crushed chocolate cookies for a soft crunch.',
    image: u('1777393622793-eb34571abf7a'),
    image_alt: 'A hand holding a soft cookie topped with white chocolate and crushed chocolate cookie pieces',
  },
  {
    id: 'tiramisu-box', name: 'Tiramisu Box', section: 'boxes', tag: 'Tiffin',
    description: 'Coffee-soaked sponge and whipped mascarpone, layered in a take-home tiffin and finished with cocoa.',
    image: '/images/tiramisu-box-800.jpg',
    image_alt: 'Tiramisu in a clear take-home box, dusted with cocoa, with ladyfingers and coffee beans alongside',
  },
  {
    id: 'brownie-box', name: 'Brownie Box', section: 'boxes',
    description: 'Dense, fudgy brownies with a crackly top, cut into squares and packed to share.',
    image: u('1564355808539-22fda35bed7e'),
    image_alt: 'Squares of fudgy chocolate brownie with crackly, sugar-dusted tops on brown paper',
  },
  {
    id: 'bento-cheesecake', name: 'Bento Cheesecake', section: 'boxes', tag: 'New',
    description: 'A small, creamy baked cheesecake in a bento box — just right for one or two.',
    image: u('1524351199678-941a58a3df50'),
    image_alt: 'A slice of creamy baked cheesecake topped with a raspberry and a blueberry',
  },
  ...[
    {
      id: 'chocolate-truffle-cake', name: 'Chocolate Truffle Cake', tag: 'Bestseller',
      description: 'Moist chocolate sponge layered with dark chocolate ganache and finished with a glossy drip.',
      image: u('1578985545062-69928b1d9587'),
      image_alt: 'A tall chocolate cake with a ganache drip and piped chocolate rosettes on top',
    },
    {
      id: 'black-forest-cake', name: 'Black Forest Cake',
      description: 'Chocolate sponge, whipped cream and cherries, stacked high and crowned with more cherries.',
      image: u('1606890737304-57a1ca8a5b62'),
      image_alt: 'A layered black forest cake with cream and dark cherries spilling over the top',
    },
    {
      id: 'berry-celebration-cake', name: 'Berry Celebration Cake',
      description: 'Vanilla sponge with fresh cream and a crown of seasonal berries — made for birthdays.',
      image: u('1535141192574-5d4897c12636'),
      image_alt: 'A white two-tier cake topped with strawberries, raspberries and blueberries',
    },
  ].map((c) => ({
    ...c, section: 'cakes', allows_message: 1,
    options: [{ label: '1 lb', price: null }, { label: '2 lb', price: null }, { label: '3 lb', price: null }],
  })),
];

export const DEFAULT_SETTINGS = {
  shop_name: 'The Sweet Sin',
  shop_tagline: 'Patisserie',     // the small line under the name
  shop_font: 'classic',           // a font pair from src/brand.js
  shop_theme: 'burgundy',         // a colour theme from src/brand.js, or 'custom'
  shop_color: '#6B1F2E',          // the main colour when the theme is 'custom'
  currency: 'NPR',
  instagram: '',
  whatsapp: '',
  email: '',
  ordering_open: '1',
  closed_message: "We're taking a short break from orders. Check back soon!",
  delivery_note: 'Delivery inside the valley. We confirm the delivery charge when we call.',
  min_notice_days: '2', // earliest pickup/delivery is this many days after ordering
  notify_email: '',
  closed_days: '[]',            // weekdays nobody can pick, 0 = Sunday
  closed_dates: '[]',           // holidays: [{ from, to, note }]
  daily_limit: '0',             // most orders for one day; 0 = no limit
  delivery_mode: 'ask',         // see DELIVERY_MODES in src/ordering.js
  delivery_fee: '0',
  delivery_areas: '[]',         // [{ name, fee }]
  shop_content: '{}',           // changes to the words and photos in src/content.js
  menu_sections: JSON.stringify(DEFAULT_SECTIONS),
};
