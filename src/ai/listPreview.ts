// "Add many": pasted text becomes a card. It is saved through the same confirm as a chat card.
import { parseProductList } from '../services/listParser';
import { saveAction } from './agentService';
import { listCard } from './batch';
import { batchCard, proposeProducts } from './propose';

export async function previewList(userId: string, text: string) {
  const { items, ask } = await proposeProducts(userId, parseProductList(text));
  const card = items.length ? batchCard(items, ask) : { reply: ask || 'I could not read any items. Write one per line: name price unit.' };
  if (card.proposal?.data.type !== 'batch') return { reply: card.reply };
  const action = await saveAction(userId, card.proposal.data, card.proposal.summary, 'business');
  return { reply: card.reply, pendingAction: { id: action.id as string, summary: action.summary }, list: listCard(card.proposal.data) };
}
