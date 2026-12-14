import assert from 'node:assert/strict';
import {
  buildWhiteboardRequestFromChat,
  deriveTitleFromInput,
} from './documentTextExtract';

{
  // 1. Derives clean titles from filenames or pasted markdown/notes
  assert.equal(deriveTitleFromInput('distributed_raft_consensus.pdf', 'ignored text'), 'distributed raft consensus');
  assert.equal(deriveTitleFromInput(undefined, '# Dijkstra Shortest Path\nGiven weighted edges...'), 'Dijkstra Shortest Path');

  // 2. Combines uploaded PDF text with user focus prompt
  const withPdf = buildWhiteboardRequestFromChat({
    fileName: 'tcp_congestion_control.pdf',
    fileText: 'AIMD increases congestion window by 1 MSS per RTT and halves on loss.',
    promptText: 'Compare slow start vs congestion avoidance',
    targetMinutes: 6,
  });
  assert.equal(withPdf.title, 'tcp congestion control');
  assert.equal(withPdf.topic, 'Compare slow start vs congestion avoidance');
  assert.ok(withPdf.content.startsWith('Focus Question: Compare slow start'));
  assert.ok(withPdf.content.includes('AIMD increases congestion window'));
  assert.equal(withPdf.targetMinutes, 6);

  // 3. Direct chat prompt without file uses concise defaults
  const chatOnly = buildWhiteboardRequestFromChat({
    promptText: 'Draw a pulley system and derive acceleration with gravity',
  });
  assert.equal(chatOnly.title, 'Draw a pulley system and derive acceleration with gravity');
  assert.equal(chatOnly.targetMinutes, 4);
  assert.ok(chatOnly.content.includes('pulley system'));
}

console.log('OK: documentTextExtract');
