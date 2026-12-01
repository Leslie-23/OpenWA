import {
  AutoReplyAiService,
  buildSystemPrompt,
  formatCatalog,
  HANDOFF_MARKER,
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
