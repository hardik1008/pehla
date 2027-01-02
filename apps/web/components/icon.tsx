/** One line weight and one size, so they read as a set. Without a word beside it, the link around it needs a label. */
const PATHS = {
  home: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z",
  explore: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5",
  orders: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  wallet: "M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h12M16 13h.01",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6",
  saved: "M12 20.3S3.5 15.4 3.5 9.2c0-2.700 2.100-4.700 4.500-4.700 1.700 0 3.200.9 4 2.400.8-1.500 2.300-2.400 4-2.400 2.400 0 4.500 2 4.500 4.700 0 6.200-8.500 11.100-8.500 11.100z",
  updates: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
} as const;
export const Icon = ({ name, size = 25 }: { name: keyof typeof PATHS; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>;
