import { sendMessage } from '../src/channels/telegram.js';

const text = process.argv.slice(2).join(' ') || 'ping from mobile-llm-bridge';
const result = await sendMessage(text);
console.log('sent:', result.message_id);
