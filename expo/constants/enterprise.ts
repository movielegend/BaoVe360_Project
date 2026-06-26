// MovieLegend Enterprise UI tokens — import alongside Colors
// DO NOT change core Colors — these are additive tokens only

export const Glass = {
  card: {
    backgroundColor: "#111D2E",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.07)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  } as const,
  cardLight: {
    backgroundColor: "#1A2942",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5,
  } as const,
};

export const Glow = {
  // Subtle blue corner glow — use as absolute background element
  blue: "rgba(37,99,235,0.06)",
  blueMid: "rgba(37,99,235,0.04)",
  transparent: "transparent",
};

export const Motion = {
  fast: 180,
  normal: 220,
  slow: 280,
};
