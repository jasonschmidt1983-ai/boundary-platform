// Club branding, per workspace. Boundary is the product; each state or club shows its own logo.
// To add a club: put its files in public/brands/<code>/ (logo.png = full logo, shield.png = mark
// without words) and add an entry below keyed by its workspace id.
export const BRANDS = {
  'a0402700-0000-4000-8000-000000000001': {
    code: 'act',
    name: 'Blind Cricket ACT',
    logo: 'brands/act/logo.png',
    shield: 'brands/act/shield.png',
  },
};
export const brandFor = id => BRANDS[id] || null;
