import type {
	LiftsDb,
	SupplementalTemplateDb,
	TrainingBlockDb,
	TrainingCycleDb,
	WeekTemplateDb
} from '$lib/types';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { sql } from '$lib/server/db';

type Cycle = TrainingCycleDb &
	SupplementalTemplateDb &
	TrainingBlockDb & {
		block_name: string;
		block_completed_date: string | null;
		template_name: string;
	};

export type Session = WeekTemplateDb & {
	lift_name: string;
	session_id: number;
	planned_date: string;
	status: 'planned' | 'completed' | 'skipped';
	lift_id: number;
	week_number_in_cycle: number;
	// The one the session was done at when completed, otherwise the lift's current one
	training_max: number;
};

export const load: PageServerLoad = async ({ params }) => {
	const cycleId = params.id;

	const cycle =
		sql.get`SELECT *, tb.name AS block_name, tb.completed_date AS block_completed_date, st.name AS template_name FROM cycles AS c
     INNER JOIN training_blocks as tb ON tb.id = c.block_id
     LEFT JOIN supplemental_templates AS st on st.id = c.supplemental_template_id
where c.id = ${cycleId}` as Cycle;

	if (!cycle) error(404, 'Fant ikke syklusen');

	const sessions =
		sql.all`SELECT w.*, s.id AS session_id, s.planned_date, s.status, s.lift_id, s.week_number_in_cycle, l.name AS lift_name,
            COALESCE((SELECT mw.training_max FROM main_work AS mw WHERE mw.session_id = s.id ORDER BY mw.id DESC LIMIT 1), l.current_training_max) AS training_max FROM workout_sessions as s
            LEFT JOIN lifts as l ON l.id = s.lift_id
            LEFT JOIN week_templates as w ON w.id = s.week_template_id
            WHERE cycle_id = ${cycleId}
            ORDER BY s.planned_date
` as Session[];
	const lifts = sql.all`SELECT * FROM lifts` as LiftsDb[];

	const title = `Syklus ${cycle.cycle_number_in_block}`;

	return { title, cycle, sessions, lifts };
};
