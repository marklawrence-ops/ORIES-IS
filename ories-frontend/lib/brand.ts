/**
 * The name the deployment shows its users, set at build time with NEXT_PUBLIC_BRAND ('oris' by default).
 * It must match the backend's ORIES_BRAND. 'oris' is the Research-only capstone deployment (Office of Research
 * Information System); 'ories' is the full Office of Research, Innovation, and Extension Services deployment.
 */
const BRANDS = {
    oris: {
        short: 'ORIS',
        long: 'Office of Research Information System',
        tagline: 'EVSU Office of Research',
        office: 'the Office of Research',
        officeName: 'Office of Research',
        staff: 'Office of Research staff',
        workspace: 'ORIS Workspace',
    },
    ories: {
        short: 'ORIES-IS',
        long: 'Office of Research, Innovation, and Extension Services Information System',
        tagline: 'EVSU Research Office',
        office: 'the ORIES office',
        officeName: 'ORIES',
        staff: 'ORIES staff',
        workspace: 'ORIES Workspace',
    },
} as const;

export type BrandKey = keyof typeof BRANDS;

export const BRAND_KEY: BrandKey = process.env.NEXT_PUBLIC_BRAND === 'ories' ? 'ories' : 'oris';

export const BRAND = BRANDS[BRAND_KEY];

/** The Vice President's office, spelled out as the university names it. */
export const VP_TITLE = 'Vice President for Research, Innovation, and Extension Services';
