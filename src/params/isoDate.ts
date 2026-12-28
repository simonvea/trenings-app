import { isIsoDate } from '$lib/date';
import type { ParamMatcher } from '@sveltejs/kit';

export const match = isIsoDate satisfies ParamMatcher;
