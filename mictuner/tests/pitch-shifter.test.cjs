const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { test } = require('node:test')

function loadPitchProcessor() {
  const processors = new Map()
  const sandbox = {
    AudioWorkletProcessor: class AudioWorkletProcessor {},
    Float32Array,
    Math,
    registerProcessor: (name, processor) => processors.set(name, processor),
  }
  const source = fs.readFileSync(path.join(__dirname, '../public/audio/pitch-shifter-processor.js'), 'utf8')
  vm.runInNewContext(source, sandbox, { filename: 'pitch-shifter-processor.js' })
  return processors.get('mictune-pitch-shifter')
}

function measurePitch(processorClass, semitones) {
  const processor = new processorClass()
  const sampleRate = 48_000
  const blockSize = 128
  const rendered = []
  let cursor = 0

  for (let block = 0; block < 400; block += 1) {
    const input = new Float32Array(blockSize)
    const output = new Float32Array(blockSize)
    for (let sample = 0; sample < blockSize; sample += 1) {
      input[sample] = Math.sin((2 * Math.PI * 440 * (cursor + sample)) / sampleRate)
    }
    cursor += blockSize
    processor.process([[input]], [[output]], { semitones: new Float32Array([semitones]) })
    rendered.push(...output)
  }

  const analysis = rendered.slice(10_000, rendered.length - 5_000)
  let positiveCrossings = 0
  for (let index = 1; index < analysis.length; index += 1) {
    if (analysis[index - 1] <= 0 && analysis[index] > 0) positiveCrossings += 1
  }
  return positiveCrossings * sampleRate / analysis.length
}

test('the pitch shifter preserves the original pitch at zero semitones', () => {
  const PitchProcessor = loadPitchProcessor()
  const measured = measurePitch(PitchProcessor, 0)
  assert.ok(Math.abs(measured - 440) < 4, `expected about 440 Hz, got ${measured.toFixed(1)} Hz`)
})

test('the pitch shifter raises and lowers the voice by the selected semitones', () => {
  const PitchProcessor = loadPitchProcessor()
  const raised = measurePitch(PitchProcessor, 5)
  const lowered = measurePitch(PitchProcessor, -5)

  assert.ok(Math.abs(raised - 440 * 2 ** (5 / 12)) < 25, `expected about 587 Hz, got ${raised.toFixed(1)} Hz`)
  assert.ok(Math.abs(lowered - 440 * 2 ** (-5 / 12)) < 25, `expected about 330 Hz, got ${lowered.toFixed(1)} Hz`)
})
