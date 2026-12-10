const base = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false } as const;

export const ChevronIcon = () => (<svg {...base}><path d="M6 9l6 6 6-6" /></svg>);
export const FilterIcon = () => (<svg {...base}><path d="M4 5h16l-6 8v6l-4-2v-4z" /></svg>);
export const PrintIcon = () => (<svg {...base}><path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z" /></svg>);
export const PrevIcon = () => (<svg {...base}><path d="M15 6l-6 6 6 6" /></svg>);
export const NextIcon = () => (<svg {...base}><path d="M9 6l6 6-6 6" /></svg>);
export const CheckIcon = () => (<svg {...base}><path d="M5 12l5 5 9-10" /></svg>);
