// Everything the panel offers besides the body and face sliders, which live in werewolf-model.js.
import { ENVIRONMENTS } from './fur.js';

// One more surrounding for the fur renderer, same fields as its own list.
ENVIRONMENTS.bloodmoon = { top: [.16, .07, .09], mid: [.30, .10, .08], low: [.07, .03, .03], glow: [2.0, .42, .20], at: [165, 22, 14], bg0: [.12, .020, .016], bg1: [.045, .012, .016], floor: [.085, .035, .032] };

// Base models. Lithe is the original, werewolf.bin; the others hold only the places of the same vertices and their joints.
// Saved designs store the key on the left, so change only the label to rename one.
export const BASES = { original: { label: 'Lithe' }, bodybuilder: { label: 'Bodybuilder', file: 'bodybuilder.bin' }, strut: { label: 'Muscular', file: 'strut.bin' } };
export const FIRST_BASE = 'strut'; // what a new visitor sees

export const PRESETS = {
  'Alpha brute': { hunch: .15, headSize: -.1, neck: .7, shoulders: .8, chest: .8, upperArm: .8, forearm: .7, hands: .35, thighs: .5, calves: .4, muzzleDepth: .35, muzzleWidth: .3, jawWidth: .6, brow: .6, browAngle: .4, eyeSize: -.2, earSize: -.25, fangs: .3 },
  'Lean stalker': { hunch: .45, height: .15, shoulders: -.2, chest: -.5, waist: -.4, belly: -1, upperArm: -.55, forearm: -.3, armLength: .6, hands: .3, claws: .5, legLength: .5, thighs: -.45, calves: -.3, neck: -.4, tailLength: .3, muzzleLength: .5, muzzleWidth: -.4, cheeks: -.3, earSize: .35, eyeSlant: .5, eyeOpen: -.2 },
  'Old silverback': { hunch: .9, neck: .5, chest: .6, belly: .47, waist: .72, shoulders: .5, armLength: .4, forearm: .8, hands: .5, legLength: -.45, thighs: .1, headSize: .25, muzzleDepth: .5, muzzleLength: -.2, brow: .9, eyeOpen: -.45, earSize: -.3, earSplay: .5, jawWidth: .4, cheeks: .5 },
  'Young pack wolf': { height: -.4, hunch: -.3, headSize: .35, neck: -.35, shoulders: -.3, chest: -.3, upperArm: -.4, forearm: -.3, feet: .3, muzzleLength: -.3, muzzleDepth: -.2, earSize: .7, eyeSize: .5, brow: -.5, browAngle: -.4, jawOpen: .1, fangs: -.4, tailBulk: .5 },
};
export const COATS = {
  'Timber wolf': { pattern: 'wolf grey', base: '#77716d', mark: '#1d1a1b', paleColor: '#cbc3b7', under: '#57504c', eye: '#d98f1f', pale: .85, scale: 1, softness: .4 },
  'Dark umber': { pattern: 'wolf grey', base: '#4a4240', mark: '#171314', paleColor: '#8d8178', under: '#2b2424', eye: '#cfd6dc', pale: .7, scale: 1, softness: .5 },
  'Red saddle': { pattern: 'saddle', base: '#93623e', mark: '#17120f', paleColor: '#cfae8a', under: '#5d4433', eye: '#c98a2c', pale: .85, scale: 1, softness: .35 },
  'Dark brindle': { pattern: 'brindle', base: '#83603f', mark: '#1a1412', paleColor: '#a08262', under: '#47352a', eye: '#d7a03a', pale: .4, scale: 1, softness: .3 },
  'Old silver': { pattern: 'grizzled', base: '#2f2c2c', mark: '#141213', paleColor: '#d9d8d6', under: '#29262a', eye: '#a9d3e8', pale: .3, scale: 1, softness: .4 },
  'Midnight': { pattern: 'solid', base: '#1d1b1f', mark: '#0c0b0d', paleColor: '#35313a', under: '#151316', eye: '#e2b23a', pale: .5, scale: 1, softness: .4 },
  'Snow': { pattern: 'solid', base: '#d8d3ca', mark: '#6d6864', paleColor: '#efebe4', under: '#a39b92', eye: '#7fb4d6', pale: .7, scale: 1, softness: .5 },
  'Chestnut': { pattern: 'solid', base: '#6b4a34', mark: '#241811', paleColor: '#a88768', under: '#453125', eye: '#cf9a34', pale: .8, scale: 1, softness: .5 },
  'Piebald': { pattern: 'patches', base: '#cfc8bc', mark: '#2a2526', paleColor: '#e6e0d6', under: '#847c74', eye: '#7fb4d6', pale: .6, scale: 1, softness: .3 },
};
export const LIGHTS = { // surroundings bring matching lamps
  studio: { keyAz: 38, keyEl: 42, keyPower: 2.5, keyColor: '#fff5e8', rimAz: 205, rimEl: 32, rimPower: 2.1, rimColor: '#cfdeff', envPower: 1, exposure: 1 },
  moonlight: { keyAz: -62, keyEl: 48, keyPower: 1.5, keyColor: '#a9c6ff', rimAz: 160, rimEl: 38, rimPower: 4, rimColor: '#c3d6ff', envPower: 1.2, exposure: 1.25 },
  dusk: { keyAz: 70, keyEl: 16, keyPower: 2.6, keyColor: '#ffb27a', rimAz: 160, rimEl: 14, rimPower: 5, rimColor: '#ff9a55', envPower: .8, exposure: 1 },
  bloodmoon: { keyAz: -40, keyEl: 40, keyPower: 2, keyColor: '#ffd9c4', rimAz: 165, rimEl: 28, rimPower: 6, rimColor: '#ff5a38', envPower: 1, exposure: 1.1 },
  overcast: { keyAz: 10, keyEl: 70, keyPower: 1, keyColor: '#f4f8ff', rimAz: 200, rimEl: 50, rimPower: .6, rimColor: '#e8f0ff', envPower: 1, exposure: 1 },
};
const pc = v => Math.round(v * 100) + '%', deg = v => Math.round(v) + '°', x1 = v => (+v).toFixed(1), tx = v => '×' + (+v).toFixed(2);
export const PANES = {
  Coat: [['h', 'Coats'], ['coats'], ['h', 'Pattern'], ['choice', 'pattern', { solid: 'Solid', saddle: 'Saddle', brindle: 'Brindle', grizzled: 'Grizzled', 'wolf grey': 'Wolf grey', patches: 'Patches' }],
    ['h', 'Colours'], ['colors', { base: 'Main', mark: 'Markings', paleColor: 'Pale parts', under: 'Undercoat', eye: 'Eyes' }],
    ['h', 'Markings'], ['s', 'strength', 'Strength', 0, 1, pc], ['s', 'scale', 'Size or reach', .2, 2, tx], ['s', 'softness', 'Edge softness', 0, 1, pc], ['s', 'pale', 'Pale underside', 0, 1, pc], ['s', 'variation', 'Hair to hair variation', 0, 1, pc], ['shuffle']],
  Fur: [['h', 'Volume'], ['s', 'length', 'Length', .3, 2, tx], ['s', 'mane', 'Mane and ruff', .5, 1.8, tx], ['s', 'density', 'Density', .15, 1, pc], ['s', 'thickness', 'Hair thickness', .5, 1.8, tx], ['s', 'undercoat', 'Undercoat depth', .2, .8, pc],
    ['h', 'Tufts'], ['s', 'chestTuft', 'Chest line and tuft', 0, 1.8, tx], ['s', 'trail', 'Treasure trail', 0, 1.8, tx], ['s', 'pits', 'Armpit tufts', 0, 1.8, tx], ['s', 'earTuft', 'Ear tufts', 0, 1.8, tx], ['s', 'fluff', 'Crotch fluff', .3, 1.8, tx],
    ['h', 'Grooming'], ['s', 'clumping', 'Clumping', 0, 1, pc], ['s', 'lift', 'Lift off the skin', 0, .8, pc], ['s', 'droop', 'Weight', 0, .8, pc], ['s', 'drape', 'Follow the body', 0, 1, pc], ['s', 'curl', 'Curl', 0, 1, pc], ['s', 'wind', 'Wind', 0, 1, pc],
    ['h', 'Shine'], ['s', 'sheen', 'Sheen', 0, 3, tx], ['s', 'second', 'Second highlight', 0, 3, tx], ['s', 'warmth', 'Second highlight warmth', 0, 1, pc], ['s', 'tilt', 'Highlight spacing', 0, 12, x1], ['s', 'glints', 'Glints', 0, 1, pc], ['s', 'roughness', 'Roughness', .2, .7, pc], ['s', 'glow', 'Light through hair', 0, 2.5, tx], ['s', 'earGlow', 'Light through ears', 0, 2.5, tx]],
  Light: [['h', 'Surroundings'], ['choice', 'env', { studio: 'Studio', moonlight: 'Moonlight', dusk: 'Dusk', overcast: 'Overcast', bloodmoon: 'Blood moon' }], ['s', 'envPower', 'Strength', 0, 3, tx], ['s', 'envTurn', 'Turn', -180, 180, deg], ['s', 'exposure', 'Exposure', .3, 2.5, tx], ['s', 'auto', 'Auto exposure', 0, 1, pc],
    ['h', 'Tone curve'], ['choice', 'curve', { tony: 'Tony McMapface', neutral: 'Neutral' }],
    ['h', 'Key light'], ['colors', { keyColor: 'Colour' }], ['s', 'keyPower', 'Strength', 0, 8, x1], ['s', 'keyAz', 'Around', -180, 180, deg], ['s', 'keyEl', 'Height', 2, 88, deg], ['s', 'keySoft', 'Shadow softness', 0, 1, pc],
    ['h', 'Rim light'], ['colors', { rimColor: 'Colour' }], ['s', 'rimPower', 'Strength', 0, 10, x1], ['s', 'rimAz', 'Around', 0, 360, deg], ['s', 'rimEl', 'Height', 2, 88, deg]]
};
