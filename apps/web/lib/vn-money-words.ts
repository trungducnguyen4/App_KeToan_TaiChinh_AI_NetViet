const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const UNITS = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

function readThreeDigits(num: number, showZeroHundred: boolean): string {
  const hundred = Math.floor(num / 100);
  const ten = Math.floor((num % 100) / 10);
  const unit = num % 10;
  let res = "";

  if (hundred > 0 || showZeroHundred) {
    res += `${DIGITS[hundred]} trăm`;
    if (ten === 0 && unit > 0) {
      res += " lẻ";
    }
  }

  if (ten > 1) {
    res += `${res ? " " : ""}${DIGITS[ten]} mươi`;
    if (unit === 1) res += " mốt";
    else if (unit === 4) res += " tư";
    else if (unit === 5) res += " lăm";
    else if (unit > 0) res += ` ${DIGITS[unit]}`;
  } else if (ten === 1) {
    res += `${res ? " " : ""}mười`;
    if (unit === 5) res += " lăm";
    else if (unit > 0) res += ` ${DIGITS[unit]}`;
  } else if (unit > 0) {
    res += `${res ? " " : ""}${DIGITS[unit]}`;
  }

  return res.trim();
}

export function numberToVietnameseWords(rawAmount: number): string {
  const amount = Math.round(Number(rawAmount) || 0);
  if (amount === 0) return "Không đồng";

  const isNegative = amount < 0;
  let n = Math.abs(amount);
  const groups: number[] = [];
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g > 0) {
      const showZeroHundred = i < groups.length - 1;
      const words = readThreeDigits(g, showZeroHundred);
      const unit = UNITS[i] || "";
      parts.push(unit ? `${words} ${unit}` : words);
    }
  }

  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  const sentence = joined.charAt(0).toUpperCase() + joined.slice(1);
  return `${isNegative ? "Âm " : ""}${sentence} đồng chẵn`;
}
