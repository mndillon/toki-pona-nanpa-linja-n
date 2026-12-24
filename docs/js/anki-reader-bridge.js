/* Public integration surface for the next Reader release. */
export {readReaderDeck,readReaderImage,saveReaderTranscription,subscribeDeckChanges} from './anki-study-storage.js?v=114';
export {TRANSCRIPTION_PENDING} from './anki-reader-transcription.js?v=114';
export function readerDeckUrl(id,cardId){const url=new URL('./sitelen-pona-reader.html',location.href);url.searchParams.set('deckId',id);if(cardId)url.searchParams.set('cardId',cardId);return url.href;}
export function builderDeckUrl(id,cardId){const url=new URL('./anki-deck-builder.html',location.href);url.searchParams.set('deckId',id);if(cardId)url.searchParams.set('cardId',cardId);return url.href;}
