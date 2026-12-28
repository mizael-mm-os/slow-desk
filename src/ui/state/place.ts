const PLACES = [12, 13, 14, 15, 16, 17, 22, 23, 24, 25, 26, 27, 32, 33, 34, 35, 36, 37];
export const pickPlace = () => PLACES[Math.floor(Math.random() * PLACES.length)] ?? 24;

