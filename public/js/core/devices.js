// Suggestions for the device form. Free text is still allowed: these only prefill the lists.
const R = (pre, list) => list.map((x) => `${pre} ${x}`);
const iph = (n, v = ['', 'Pro', 'Pro Max', 'mini', 'Plus']) => v.map((s) => `iPhone ${n}${s ? ` ${s}` : ''}`);

const PHONES = {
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

const TABLETS = {
  Apple: [...R('iPad', ['(9th gen)', '(10th gen)', 'Air (M2)', 'Air (5th gen)', 'Pro 11"', 'Pro 12.9"', 'mini 6']), 'iPad (7th gen)', 'iPad (8th gen)'],
  Samsung: R('Galaxy Tab', ['A7 Lite', 'A8', 'A9', 'A9+', 'S6 Lite', 'S7 FE', 'S8', 'S9', 'S9 FE', 'Active 4 Pro']),
  Huawei: R('MatePad', ['T10', 'T10s', '11', 'Pro', 'SE']),
  Lenovo: R('Lenovo Tab', ['M7', 'M8', 'M9', 'M10', 'P11', 'P12']),
  Xiaomi: ['Redmi Pad', 'Redmi Pad SE', 'Xiaomi Pad 5', 'Xiaomi Pad 6'],
  Tecno: ['Tecno Megapad 10', 'Tecno Megapad 11'],
  Amazon: R('Fire', ['7', 'HD 8', 'HD 10', 'Max 11']),
  Microsoft: R('Surface', ['Go 2', 'Go 3', 'Pro 7', 'Pro 8', 'Pro 9']),
  Nokia: ['Nokia T10', 'Nokia T20'],
};
const LAPTOPS = {
  HP: [...R('HP', ['250 G8', '250 G9', '255 G8', 'Pavilion 15', 'Pavilion x360', 'Envy 13', 'Envy x360', 'Spectre x360', 'Victus 15', 'Omen 16', 'ProBook 450 G8', 'ProBook 440 G7', 'EliteBook 840 G5', 'EliteBook 840 G7', 'EliteBook 850 G8', 'EliteBook x360 1030', 'ZBook Firefly', 'Chromebook 14', 'Stream 14'])],
  Dell: [...R('Dell', ['Latitude 5400', 'Latitude 5410', 'Latitude 5420', 'Latitude 7490', 'Latitude E7470', 'Inspiron 14', 'Inspiron 15 3511', 'Inspiron 15 5502', 'Vostro 3510', 'Vostro 3520', 'XPS 13', 'XPS 15', 'Precision 5540', 'G15 Gaming', 'Alienware m15'])],
  Lenovo: [...R('Lenovo', ['ThinkPad T14', 'ThinkPad T480', 'ThinkPad T490', 'ThinkPad X270', 'ThinkPad X1 Carbon', 'ThinkPad E14', 'ThinkPad L14', 'ThinkBook 15', 'IdeaPad 1', 'IdeaPad 3', 'IdeaPad 5', 'IdeaPad Gaming 3', 'Yoga 7', 'Yoga Slim 7', 'Legion 5', 'Legion Pro 5'])],
  Apple: [...R('MacBook', ['Air 2017', 'Air (M1)', 'Air (M2)', 'Air (M3)', 'Air 15" (M2)', 'Pro 13" 2019', 'Pro 13" (M1)', 'Pro 13" (M2)', 'Pro 14" (M1 Pro)', 'Pro 14" (M3)', 'Pro 16" 2019', 'Pro 16" (M1 Pro)', 'Pro 16" (M3 Pro)']), 'iMac 24" (M1)', 'Mac mini (M1)', 'Mac mini (M2)'],
  Asus: R('Asus', ['VivoBook 14', 'VivoBook 15', 'VivoBook Go 14', 'ZenBook 14', 'ZenBook Flip', 'ExpertBook B1', 'TUF Gaming F15', 'TUF Gaming A15', 'ROG Strix G15', 'ROG Zephyrus G14', 'ROG Flow X13']),
  Acer: R('Acer', ['Aspire 3', 'Aspire 5', 'Aspire 7', 'Swift 3', 'Swift 5', 'Nitro 5', 'Predator Helios 300', 'TravelMate P2', 'Chromebook 315', 'Spin 5']),
  Microsoft: R('Surface', ['Laptop 3', 'Laptop 4', 'Laptop 5', 'Laptop Go', 'Pro 7', 'Pro 8', 'Pro 9', 'Book 3']),
  Samsung: R('Galaxy Book', ['2', '3', '3 Pro', '3 360', 'Go']),
  Huawei: R('MateBook', ['D14', 'D15', 'D16', '13', '14', 'X Pro']),
  MSI: R('MSI', ['Modern 14', 'Modern 15', 'Prestige 14', 'GF63 Thin', 'Katana GF66', 'Cyborg 15', 'Raider GE']),
  Toshiba: R('Toshiba', ['Satellite C50', 'Satellite L50', 'Satellite Pro', 'Tecra A50', 'Portege Z30']),
  Razer: R('Razer', ['Blade 14', 'Blade 15', 'Blade 17']),
  Infinix: R('Infinix', ['InBook X1', 'InBook X2', 'InBook Y1 Plus', 'Zerobook Ultra']),
  Tecno: R('Tecno', ['Megabook T1', 'Megabook K15S']),
  Chuwi: R('Chuwi', ['HeroBook Pro', 'Gemibook', 'CoreBook X']),
};
const WATCHES = {
  Apple: [...R('Apple Watch', ['Series 4', 'Series 5', 'Series 6', 'Series 7', 'Series 8', 'Series 9', 'Series 10', 'SE', 'SE (2nd gen)', 'Ultra', 'Ultra 2'])],
  Samsung: [...R('Galaxy Watch', ['Active', 'Active 2', '3', '4', '4 Classic', '5', '5 Pro', '6', '6 Classic', '7', 'FE']), 'Galaxy Fit 3', 'Galaxy Fit 2'],
  Huawei: [...R('Huawei Watch', ['GT 2', 'GT 2 Pro', 'GT 3', 'GT 3 Pro', 'GT 4', 'Fit', 'Fit 2', 'Fit 3', 'D', 'Ultimate']), 'Huawei Band 7', 'Huawei Band 8', 'Huawei Band 9'],
  Xiaomi: ['Xiaomi Watch S1', 'Xiaomi Watch 2 Pro', 'Redmi Watch 3', 'Redmi Watch 4', 'Smart Band 7', 'Smart Band 8', 'Smart Band 9'],
  Garmin: R('Garmin', ['Forerunner 55', 'Forerunner 245', 'Forerunner 255', 'Forerunner 955', 'Venu 2', 'Venu 3', 'Vivoactive 4', 'Vivoactive 5', 'Fenix 6', 'Fenix 7', 'Instinct 2']),
  Fitbit: R('Fitbit', ['Charge 4', 'Charge 5', 'Charge 6', 'Inspire 3', 'Versa 3', 'Versa 4', 'Sense', 'Sense 2']),
  Amazfit: R('Amazfit', ['Bip 3', 'Bip 5', 'GTS 4', 'GTR 4', 'T-Rex 2', 'Balance', 'Band 7']),
  Google: ['Pixel Watch', 'Pixel Watch 2', 'Pixel Watch 3'],
  Oppo: ['Oppo Watch', 'Oppo Watch 3', 'Oppo Band 2'],
  Realme: ['Realme Watch 2', 'Realme Watch 3', 'Realme Watch S', 'Realme Band 2'],
  Tecno: ['Tecno Watch 2', 'Tecno Watch GT', 'Tecno Watch Pro'],
  Itel: ['Itel Smart Watch 1', 'Itel Smart Watch 2'],
  Oraimo: R('Oraimo', ['Watch 2 Pro', 'Watch 3', 'Watch 4 Plus']),
  Kids: ['Kids smartwatch (4G)', 'Kids GPS watch'],
};
const CONSOLES = {
  PlayStation: ['PlayStation 5', 'PlayStation 5 Digital', 'PlayStation 5 Slim', 'PlayStation 4', 'PlayStation 4 Slim', 'PlayStation 4 Pro', 'PlayStation 3', 'PS5 DualSense controller', 'PS4 DualShock 4 controller', 'PS VR2', 'PlayStation Portal'],
  Xbox: ['Xbox Series X', 'Xbox Series S', 'Xbox One X', 'Xbox One S', 'Xbox One', 'Xbox 360', 'Xbox wireless controller'],
  Nintendo: ['Switch', 'Switch OLED', 'Switch Lite', 'Switch 2', 'Wii', 'Wii U', '3DS', 'Joy-Con', 'Pro Controller'],
  'Steam Deck': ['Steam Deck LCD', 'Steam Deck OLED'],
  Asus: ['ROG Ally', 'ROG Ally X'],
  Lenovo: ['Legion Go'],
  Meta: ['Quest 2', 'Quest 3', 'Quest 3S'],
};
const AUDIO = {
  Apple: ['AirPods (2nd gen)', 'AirPods (3rd gen)', 'AirPods Pro', 'AirPods Pro 2', 'AirPods Max', 'HomePod mini', 'EarPods'],
  Samsung: R('Galaxy Buds', ['Live', 'Pro', '2', '2 Pro', 'FE', '3', '3 Pro']),
  JBL: R('JBL', ['Flip 5', 'Flip 6', 'Charge 4', 'Charge 5', 'Go 3', 'Clip 4', 'Xtreme 3', 'Boombox 3', 'PartyBox 110', 'Tune 510BT', 'Tune 720BT', 'Live 460NC', 'Wave 200TWS']),
  Sony: R('Sony', ['WH-1000XM4', 'WH-1000XM5', 'WF-1000XM4', 'WF-1000XM5', 'WH-CH520', 'WF-C500', 'SRS-XB13', 'SRS-XB33', 'ULT Field 1']),
  Bose: R('Bose', ['QuietComfort 35 II', 'QuietComfort 45', 'QuietComfort Earbuds II', 'SoundLink Flex', 'SoundLink Mini II']),
  Beats: R('Beats', ['Studio3', 'Solo3', 'Solo 4', 'Flex', 'Fit Pro', 'Studio Buds', 'Powerbeats Pro', 'Pill']),
  Anker: R('Soundcore', ['Life Q30', 'Life Q20', 'Liberty 4', 'Liberty Air 2', 'P40i', 'Motion 300', 'Boom 2']),
  Oraimo: R('Oraimo', ['FreePods 3', 'FreePods 4', 'FreePods Pro', 'Riff', 'Boom', 'SpaceBuds', 'Necklace']),
  Xiaomi: ['Redmi Buds 4', 'Redmi Buds 5', 'Redmi Buds 5 Pro', 'Mi Speaker', 'Mi Portable Speaker'],
  Tecno: ['Tecno Buds 3', 'Tecno Buds 4', 'Tecno Hipods H2'],
  Infinix: ['Infinix XBuds', 'Infinix XE'],
  Marshall: R('Marshall', ['Emberton', 'Emberton II', 'Stanmore III', 'Acton III', 'Major IV', 'Minor III']),
  Harman: R('Harman Kardon', ['Onyx Studio', 'Aura Studio', 'Go + Play']),
  Soundcore: [],
  Sennheiser: R('Sennheiser', ['HD 450BT', 'Momentum 4', 'CX Plus', 'Accentum']),
  Hisense: ['Hisense soundbar'],
  LG: ['LG Tone Free', 'LG XBOOM Go'],
  JVC: ['JVC Gumy', 'JVC Gumy Mini'],
};
delete AUDIO.Soundcore;

// One catalogue per device Type. "Other" has no suggestions: everything is typed in.
export const CATALOG = { Phone: PHONES, Tablet: TABLETS, Laptop: LAPTOPS, Smartwatch: WATCHES, Console: CONSOLES, Audio: AUDIO, Other: {} };
export const MODELS = PHONES;
export const BRANDS = Object.keys(PHONES);
export const COLOURS = ['Black', 'White', 'Silver', 'Grey', 'Space Grey', 'Gold', 'Rose Gold', 'Blue', 'Navy Blue', 'Sierra Blue', 'Green', 'Midnight Green', 'Mint', 'Red', 'Pink', 'Purple', 'Deep Purple', 'Yellow', 'Orange', 'Titanium', 'Natural Titanium', 'Black Titanium', 'Graphite', 'Midnight', 'Starlight', 'Cream', 'Lavender', 'Brown'];


export const brandsFor = (category = 'Phone') => Object.keys(CATALOG[category] || {});

// Models for whatever was typed as the brand, inside the chosen Type ("iphone" matches iPhone; "Galaxy"/"Samsung" match Samsung).
export function modelsFor(brand, category = 'Phone') {
  const cat = CATALOG[category] || {};
  const keys = Object.keys(cat), b = String(brand || '').trim().toLowerCase();
  if (!b || !keys.length) return [];
  const key = keys.find((k) => k.toLowerCase() === b) || keys.find((k) => k.toLowerCase().startsWith(b) || b.startsWith(k.toLowerCase()));
  if (key) return cat[key];
  if (category === 'Phone') {
    if (b === 'apple') return cat.iPhone;
    if (b === 'poco' || b === 'mi') return cat.Xiaomi;
    if (b === 'nothing' || b === 'cmf') return cat['Nothing Phone'];
    if (b === 'pixel') return cat.Google;
  }
  if (category === 'Console') { if (b === 'ps' || b === 'sony' || b === 'playstation') return cat.PlayStation; if (b === 'microsoft') return cat.Xbox; }
  if (category === 'Audio' && (b === 'soundcore' || b === 'airpods')) return cat[b === 'airpods' ? 'Apple' : 'Anker'];
  return [];
}
