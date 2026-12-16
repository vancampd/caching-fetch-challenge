import { setupServer } from 'msw/node';
import { handler } from '../../framework/mock-server/handler';

// The project's mock people API, running in Node for tests.
export const server = setupServer(handler);

// Counts requests that reach the mock API. Reset before each test in
// setup-tests.ts.
export const apiRequests = { count: 0 };

server.events.on('request:start', () => {
  apiRequests.count++;
});
