import {
  AutoReplyAiService,
  buildCatalogContext,
  buildSystemPrompt,
  formatCatalog,
  HANDOFF_MARKER,
  rateLimitWaitMs,
  selectRelevantProducts,
  toWhatsAppFormatting,
} from './auto-reply.ai';

const products = [
  {
    name: 'Electric Kettle',
    brand: 'Nasco',
    model: 'KEC-1798A',
    category: 'Kitchen Appliances',
    price: 210,
    priceFormatted: 'GHS 210',
    originalPrice: 250,
    condition: 'Brand New',
    inStock: true,
    slug: 'electric-kettle-df6c06',
    specifications: { capacity: '1.7L' },
  },
  { name: 'Old Fridge', price: 900, inStock: false },
];

describe('formatCatalog', () => {
  it('renders one compact line per product with stock and link', () => {
    const text = formatCatalog(products, 'https://shop.example/products/');
    expect(text).toContain(
      '- Electric Kettle | Nasco KEC-1798A | Kitchen Appliances | GHS 210 (was 250) | Brand New | in stock | 1.7L | https://shop.example/products/electric-kettle-df6c06',
    );
    expect(text).toContain('- Old Fridge | GHS 900 | OUT OF STOCK');
  });
});

describe('selectRelevantProducts', () => {
  const catalog = [
    { name: 'Nasco Upright Refrigerator', category: 'Refrigerators', price: 1349 },
    { name: 'TCL Double Door Refrigerator', category: 'Refrigerators', price: 3500 },
    { name: 'Samsung 55" Smart TV', category: 'Televisions', price: 7000 },
    { name: 'Electric Kettle', category: 'Kitchen Appliances', price: 210 },
  ];

  it('maps everyday words to product names (fridge -> refrigerator, tv)', () => {
    expect(selectRelevantProducts(catalog, 'hi i would like to buy a fridge').map(p => p.name)).toEqual([
      'Nasco Upright Refrigerator',
      'TCL Double Door Refrigerator',
    ]);
    expect(selectRelevantProducts(catalog, 'do you have a samsung tv?')[0].name).toBe('Samsung 55" Smart TV');
  });

  it('returns nothing for small talk, and the context still lists categories', () => {
    expect(selectRelevantProducts(catalog, 'hello good morning')).toEqual([]);
    const context = buildCatalogContext(catalog, 'hello', null);
    expect(context).toContain('- Refrigerators: 2 items (GHS 1349–3500)');
    expect(context).toContain('No specific products matched');
  });
});

describe('rateLimitWaitMs', () => {
  it('reads Retry-After or the "try again in" hint', () => {
    expect(rateLimitWaitMs('3', '')).toBe(3250);
    expect(rateLimitWaitMs(null, 'Please try again in 12.5s. Need more')).toBe(12750);
    expect(rateLimitWaitMs(null, 'try again in 1m2.5s')).toBe(62750);
    expect(rateLimitWaitMs(null, 'nothing')).toBeNull();
  });
});

describe('toWhatsAppFormatting', () => {
  it('converts markdown bold, headings and links', () => {
    expect(toWhatsAppFormatting('- **TCL Fridge** – GHS 3,500  \n## Options\n[Shop](https://x.com/p)')).toBe(
      '- *TCL Fridge* – GHS 3,500\n*Options*\nShop: https://x.com/p',
    );
  });
});

describe('buildSystemPrompt', () => {
  it('includes business info, catalog, open state and the handoff marker', () => {
    const prompt = buildSystemPrompt(
      { businessInfo: 'Shop in Accra', catalogUrl: null, productLinkBase: null, customerName: 'Ama', isOpen: false },
      '- Kettle',
    );
    expect(prompt).toContain('Shop in Accra');
    expect(prompt).toContain('- Kettle');
    expect(prompt).toContain('CLOSED');
    expect(prompt).toContain(HANDOFF_MARKER);
  });
});

describe('AutoReplyAiService.reply', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    delete process.env.GROQ_API_KEY;
  });

  it('returns null without an API key', async () => {
    const service = new AutoReplyAiService();
    await expect(
      service.reply({
        businessInfo: null,
        catalogUrl: null,
        productLinkBase: null,
        customerName: 'A',
        history: [],
        message: 'hi',
        isOpen: true,
      }),
    ).resolves.toBeNull();
  });

  it('calls Groq and strips the handoff marker', async () => {
    process.env.GROQ_API_KEY = 'test';
    const fetchMock = jest.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ choices: [{ message: { content: `Someone will call you.\n${HANDOFF_MARKER}` } }] }),
          {
            status: 200,
          },
        ),
      ),
    );
    global.fetch = fetchMock;
    const service = new AutoReplyAiService();
    const result = await service.reply({
      businessInfo: 'x',
      catalogUrl: null,
      productLinkBase: null,
      customerName: 'A',
      history: [{ role: 'user', content: 'earlier' }],
      message: 'I want to pay',
      isOpen: true,
    });
    expect(result).toEqual({ text: 'Someone will call you.', handoff: true });
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    const body = JSON.parse(calls[0][1].body as string) as { messages: { role: string }[] };
    expect(body.messages.map(m => m.role)).toEqual(['system', 'user', 'user']);
  });
});
