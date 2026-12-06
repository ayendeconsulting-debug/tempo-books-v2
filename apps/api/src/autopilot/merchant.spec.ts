import { normalizeMerchant } from './merchant';

describe('normalizeMerchant', () => {
  const cases: Array<[string, string]> = [
    ['TIM HORTONS #1234 MISSISSAUGA ON', 'tim hortons'],
    ['TIM HORTONS 0567 TORONTO ON', 'tim hortons'],
    ['SQ *BLUE BOTTLE COFFEE 1234 Toronto ON', 'blue bottle coffee'],
    ['TST* THE KEG STEAKHOUSE 8812', 'the keg steakhouse'],
    ['AMZN Mktp CA*2K4LL1234', 'amazon'],
    ['Amazon.ca*RT5YH6', 'amazon'],
    ['PAYPAL *SPOTIFY 4029357733', 'spotify'],
    ['POS PURCHASE STARBUCKS 12/05 CARD 4521', 'starbucks'],
    ['NETFLIX.COM', 'netflix'],
    ['Shopify* 123456789', 'shopify'],
    ['UBER *EATS PENDING', 'uber eats'],
    ['UBER *TRIP HELP.UBER.COM', 'uber'],
    ['INTERAC E-TRANSFER TO JOHN SMITH', 'john smith'],
    ['GITHUB INC. XXXX4821 SAN FRANCISCO CA', 'github'],
    ['FPOS ESSO 7-ELEVEN 12345 BARRIE ON', 'esso'],
    ['LOBLAWS 1029 NORTH YORK ON', 'loblaws'],
    ['IDP PURCHASE - 2026-12-01 METRO 412', 'metro'],
    ['Payment to Hydro One Networks', 'hydro one networks'],
  ];

  it.each(cases)('%s -> %s', (input, key) => {
    expect(normalizeMerchant(input).key).toBe(key);
  });

  it('gives a readable display name', () => {
    expect(normalizeMerchant('SQ *BLUE BOTTLE COFFEE 1234').display).toBe('Blue Bottle Coffee');
  });

  it('handles empty and noise-only input', () => {
    expect(normalizeMerchant('')).toEqual({ key: '', display: '' });
    expect(normalizeMerchant(null)).toEqual({ key: '', display: '' });
    expect(normalizeMerchant('#1234 12/05').key).toBe('');
  });

  it('keeps different merchants apart', () => {
    expect(normalizeMerchant('STAPLES 123 TORONTO ON').key).not.toBe(normalizeMerchant('BEST BUY 123 TORONTO ON').key);
  });

  it('is stable across store numbers and cities', () => {
    const a = normalizeMerchant('LOCAL BAKERY CO 001 OTTAWA ON').key;
    const b = normalizeMerchant('Local Bakery Co #882 Kanata ON').key;
    expect(a).toBe(b);
  });
});
