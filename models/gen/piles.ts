// Handwritten inventories. Counts and colours are fixed independently of the selected designs.
import type { InventoryItem } from "../../core/types";

const stock = (lines: [string, number, number][]): InventoryItem[] =>
  lines.map(([part, colour, count]) => ({ part, colour, count }));

export const piles = [
  { name: "小堆", inventory: stock([
    ["3795", 19, 3], ["3010", 322, 4], ["3009", 322, 4], ["3004", 15, 3],
    ["3020", 19, 2], ["3005", 14, 2], ["3710", 15, 2],
  ]) },
  { name: "中堆", inventory: stock([
    ["3795", 19, 4], ["3034", 19, 3], ["3032", 19, 1], ["3031", 19, 1],
    ["3009", 322, 14], ["3010", 15, 9], ["3008", 322, 6], ["3004", 14, 3],
    ["3005", 15, 2], ["3710", 15, 3], ["3020", 322, 2], ["3023", 29, 2],
  ]) },
  { name: "板多砖少", inventory: stock([
    ["3795", 19, 4], ["3710", 15, 10], ["3666", 322, 10], ["3023", 14, 4],
    ["3020", 15, 4], ["3022", 19, 3], ["3010", 322, 2], ["3009", 322, 2],
  ]) },
];

// Reproducible UI fixture with the colours of the zero's visible pixels. Used only for the
// "上次的零件" acceptance screenshot, never for scoring or the random-pile measurement.
export const expansionDemoPile = { name: "板多砖少网页样例", inventory: stock([
  ["3023",15,2], ["3023",29,2], ["3023",322,2], ["3023",73,2],
  ["3023",0,2], ["3024",15,4], ["3460",15,2], ["3032",15,2],
  ["3666",73,2], ["3666",322,2], ["3020",15,1], ["3020",322,3], ["3020",29,2],
  ["3710",0,2], ["3710",15,4], ["3710",29,2], ["3710",322,2], ["3003",14,2],
  ["3004",1,2], ["3002",19,1],
]) };
