import type { CampusType } from '@nexa/api-contract';

/** All R7 buyer-side text (proposed wording for the owner). */
export const campusCopy = {
  marketplace: {
    title: 'Student marketplace',
    search: (name: string) => `Search ${name} first`,
    change: 'Change',
    changeLabel: (name: string) => `Browsing ${name}. Change campus`,
    chooseTitle: 'Which campus?',
    chooseBody:
      'See what students are selling on a campus. Not a student? You can still browse one.',
    choose: 'Choose a campus',
    emptyTitle: (name: string) => `Nothing from ${name} yet`,
    emptyBody: 'Try another campus, or check back soon.',
    safety: 'Meeting on campus',
    verified: 'Verified students',
    offTitle: 'The student marketplace isn’t open yet',
    offAction: 'Browse Discover',
  },
  picker: {
    title: 'Choose a campus',
    note: 'Not a student? You can still browse a campus.',
    search: 'Search by name, e.g. UNILAG',
    recent: 'Recent',
    nearby: 'Near you',
    all: 'All campuses',
    results: 'Results',
    noneTitle: 'We couldn’t find that campus',
    noneBody: 'Check the spelling, or try the short name, like UNILAG.',
  },
  types: {
    university: 'Universities',
    polytechnic: 'Polytechnics',
    college_of_education: 'Colleges of education',
  } satisfies Record<CampusType, string>,
};
