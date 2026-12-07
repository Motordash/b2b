// Isolated preview version: expose only the existing operator stock route.
import { Hono } from 'hono';
import routes from '../../src/commerce/stock-preview.routes';
export default new Hono().route('/api/commerce', routes);
