import { SessionService } from './session.service';

describe('SessionService.getChats fallback', () => {
  it('builds the chat list from stored messages when the engine fails', async () => {
    const rows = [
      {
        chatId: '233201@c.us',
        body: 'latest',
        timestamp: 30,
        type: 'text',
        metadata: { contact: { pushName: 'Ama' } },
      },
      { chatId: '999@g.us', body: 'group msg', timestamp: 20, type: 'text' },
      { chatId: '233201@c.us', body: 'older', timestamp: 10, type: 'text' },
      { chatId: '555@c.us', body: '', timestamp: 5, type: 'image' },
      { chatId: 'status@broadcast', body: 'status', timestamp: 40, type: 'text' },
    ];
    const service = Object.create(SessionService.prototype) as SessionService;
    Object.assign(service, {
      logger: { warn: jest.fn() },
      messageRepository: { find: jest.fn(() => Promise.resolve(rows)) },
      engines: new Map([['s1', { getChats: jest.fn(() => Promise.reject(new Error('r'))) }]]),
      findOne: jest.fn(() => Promise.resolve({})),
    });

    await expect(service.getChats('s1')).resolves.toEqual([
      { id: '233201@c.us', name: 'Ama', isGroup: false, unreadCount: 0, timestamp: 30, lastMessage: 'latest' },
      { id: '999@g.us', name: 'Group', isGroup: true, unreadCount: 0, timestamp: 20, lastMessage: 'group msg' },
      { id: '555@c.us', name: '+555', isGroup: false, unreadCount: 0, timestamp: 5, lastMessage: '[image]' },
    ]);
  });
});
