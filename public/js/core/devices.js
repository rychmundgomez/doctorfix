// Suggestions for the device form. Free text is still allowed: these only prefill the lists.
const R = (pre, list) => list.map((x) => `${pre} ${x}`);
const iph = (n, v = ['', 'Pro', 'Pro Max', 'mini', 'Plus']) => v.map((s) => `iPhone ${n}${s ? ` ${s}` : ''}`);

export const MODELS = {
  iPhone: ['iPhone 6', 'iPhone 6s', 'iPhone 7', 'iPhone 7 Plus', 'iPhone 8', 'iPhone 8 Plus', 'iPhone X', 'iPhone XR', 'iPhone XS', 'iPhone XS Max', 'iPhone SE (2020)', 'iPhone SE (2022)', ...iph(11, ['', 'Pro', 'Pro Max']), ...iph(12, ['', 'mini', 'Pro', 'Pro Max']), ...iph(13, ['', 'mini', 'Pro', 'Pro Max']), ...iph(14, ['', 'Plus', 'Pro', 'Pro Max']), ...iph(15, ['', 'Plus', 'Pro', 'Pro Max']), ...iph(16, ['', 'Plus', 'Pro', 'Pro Max']), 'iPhone 16e', ...iph(17, ['', 'Air', 'Pro', 'Pro Max']), 'iPhone 17e', ...iph(18, ['', 'Pro', 'Pro Max']), 'iPhone Duo'],
  Samsung: [...R('Galaxy A', ['03', '04', '05', '05s', '06', '13', '14', '15', '16', '23', '24', '25', '26', '34', '35', '54', '55']), ...R('Galaxy S', ['20', '21', '22', '23', '24', '25']), ...R('Galaxy S', ['21 Ultra', '22 Ultra', '23 Ultra', '24 Ultra', '25 Ultra', '24 FE']), ...R('Galaxy Note', ['9', '10', '20 Ultra']), ...R('Galaxy Z', ['Flip 5', 'Flip 6', 'Fold 5', 'Fold 6']), ...R('Galaxy M', ['13', '14', '34'])],
  Xiaomi: [...R('Xiaomi', ['12', '13', '13T', '14', '14T']), ...R('Poco', ['C65', 'M5', 'M6', 'X5', 'X6', 'F5', 'F6'])],
  Redmi: [...R('Redmi', ['9A', '9C', '10', '10C', '12', '12C', '13', '13C', 'A3', 'Note 10', 'Note 11', 'Note 12', 'Note 13', 'Note 14'])],
  Oppo: [...R('Oppo A', ['16', '17', '18', '38', '57', '58', '78', '79']), ...R('Oppo Reno', ['7', '8', '10', '11', '12']), ...R('Oppo Find', ['X5', 'X6', 'X7'])],
  Tecno: [...R('Tecno Spark', ['8', '9', '10', '10 Pro', '20', '20 Pro', '30', '30C']), ...R('Tecno Camon', ['18', '19', '20', '20 Pro', '30', '30 Pro']), ...R('Tecno Pop', ['6', '7', '8']), ...R('Tecno Phantom', ['X2', 'V Fold'])],
  Infinix: [...R('Infinix Hot', ['10', '11', '12', '20', '30', '40', '40i', '50']), ...R('Infinix Note', ['11', '12', '30', '40']), ...R('Infinix Smart', ['6', '7', '8']), ...R('Infinix Zero', ['20', '30'])],
  Itel: [...R('Itel', ['A60', 'A70', 'P40', 'P55', 'S23', 'S24', 'Vision 3', 'Vision 5'])],
  Nokia: R('Nokia', ['C21', 'C32', 'G21', 'G42', 'X30', '105', '110', '3310']),
  Huawei: [...R('Huawei', ['P30', 'P40', 'Y6', 'Y7', 'Y9', 'Nova 9', 'Nova 11', 'Mate 20', 'Mate 30'])],
  Google: R('Pixel', ['6', '6a', '7', '7a', '8', '8a', '9', '9 Pro']),
  'Nothing Phone': ['Nothing Phone (1)', 'Nothing Phone (2)', 'Nothing Phone (2a)', 'Nothing Phone (3a)', 'CMF Phone 1'],
  OnePlus: [...R('OnePlus', ['9', '10 Pro', '11', '12', 'Nord 3', 'Nord CE 3'])],
  Realme: R('Realme', ['C30', 'C33', 'C53', 'C55', 'C67', '10', '11', '12', 'GT Neo 5']),
  Vivo: R('Vivo', ['Y12', 'Y17', 'Y20', 'Y21', 'Y27', 'Y36', 'V25', 'V27', 'V29']),
  Motorola: R('Moto', ['G13', 'G23', 'G54', 'E13', 'E22', 'Edge 40']),
  Honor: R('Honor', ['X6', 'X7', 'X8', 'X9', '90', 'Magic 5']),
  Sony: R('Xperia', ['1 V', '5 IV', '10 V']),
  Gionee: ['Gionee F103', 'Gionee P15'],
  Lenovo: ['Lenovo Tab M10', 'Lenovo K13'],
};
export const BRANDS = Object.keys(MODELS);
export const COLOURS = ['Black', 'White', 'Silver', 'Grey', 'Space Grey', 'Gold', 'Rose Gold', 'Blue', 'Navy Blue', 'Sierra Blue', 'Green', 'Midnight Green', 'Mint', 'Red', 'Pink', 'Purple', 'Deep Purple', 'Yellow', 'Orange', 'Titanium', 'Natural Titanium', 'Black Titanium', 'Graphite', 'Midnight', 'Starlight', 'Cream', 'Lavender', 'Brown'];

// Models for whatever was typed as the brand ("iphone" matches iPhone; "Galaxy"/"Samsung" match Samsung).
export function modelsFor(brand) {
  const b = String(brand || '').trim().toLowerCase();
  if (!b) return [];
  const key = BRANDS.find((k) => k.toLowerCase() === b) || BRANDS.find((k) => k.toLowerCase().startsWith(b) || b.startsWith(k.toLowerCase()));
  if (key) return MODELS[key];
  if (b === 'apple') return MODELS.iPhone;
  if (b === 'poco' || b === 'mi') return MODELS.Xiaomi;
  if (b === 'nothing' || b === 'cmf') return MODELS['Nothing Phone'];
  if (b === 'pixel') return MODELS.Google;
  return [];
}
