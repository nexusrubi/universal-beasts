// Cosmetic items. Prices are in coins, earned by playing online (logged in with Discord).
export const COLORS = [
  {id: 'c_bubblegum', name: 'Bubblegum', color: '#ff8fb1', price: 0},
  {id: 'c_sky',       name: 'Sky',       color: '#5fc8ff', price: 0},
  {id: 'c_tangerine', name: 'Tangerine', color: '#ff9a3c', price: 150},
  {id: 'c_lime',      name: 'Lime',      color: '#8ee05a', price: 150},
  {id: 'c_grape',     name: 'Grape',     color: '#a274ff', price: 250},
  {id: 'c_cherry',    name: 'Cherry',    color: '#ff4b4b', price: 250},
  {id: 'c_midnight',  name: 'Midnight',  color: '#34407a', price: 400},
  {id: 'c_ghost',     name: 'Ghost',     color: '#f2f4ff', price: 600},
  {id: 'c_gold',      name: 'Gold',      color: '#ffcf3a', price: 1000},
];
export const HATS = [
  {id: 'h_none',      name: 'No Hat',        price: 0},
  {id: 'h_party',     name: 'Party Cone',    price: 100},
  {id: 'h_bunny',     name: 'Bunny Ears',    price: 200},
  {id: 'h_horns',     name: 'Horns',         price: 250},
  {id: 'h_beanie',    name: 'Beanie',        price: 300},
  {id: 'h_tophat',    name: 'Top Hat',       price: 400},
  {id: 'h_propeller', name: 'Propeller Cap', price: 500},
  {id: 'h_crown',     name: 'Crown',         price: 1200},
];
export const ALL_ITEMS = [...COLORS, ...HATS];
export const DEFAULT_OWNED = ['c_bubblegum', 'c_sky', 'h_none'];
export const DEFAULT_EQUIPPED = {color: 'c_bubblegum', hat: 'h_none'};
export const REWARD = {round: 10, win: 50};
export const itemById = id => ALL_ITEMS.find(i => i.id === id);
export const colorOf = id => (COLORS.find(c => c.id === id) || COLORS[0]).color;
export const BOT_LOOKS = [
  {color: 'c_tangerine', hat: 'h_horns'}, {color: 'c_lime', hat: 'h_party'},
  {color: 'c_grape', hat: 'h_beanie'}, {color: 'c_cherry', hat: 'h_propeller'},
  {color: 'c_sky', hat: 'h_bunny'}, {color: 'c_midnight', hat: 'h_tophat'},
];
export const BOT_NAMES = ['Wobbles', 'Noodle', 'Jellyjam', 'Biscuit', 'Squish', 'Pudding', 'Gumdrop', 'Flopsy'];
