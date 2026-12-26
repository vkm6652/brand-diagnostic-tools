'use strict';

const ITEM_WHY = {
  proof: 'Buyers look for named clients, certificates and case studies before they trust a new supplier.',
  proposition: 'If a buyer cannot repeat whom you serve and what you solve, you stay on a longer list, or on none.',
  website: 'When a buyer checks you, the website is often the first full picture they see.',
  reputation: 'Public comments tell a buyer what others already experienced.',
  visibility: 'Most buyers start with a search for the service, not for your firm name.',
  track_record: 'Years, milestones and delivery proof show that the firm, not only one person, can finish the work.',
  linkedin: 'Many B2B buyers open LinkedIn to see whether the firm and its leaders look real and current.',
  name_logo: 'If the name or logo changes from place to place, a buyer may doubt they have the right firm.'
};

const FIRST_STEPS = {
  website: 'Name one person to own the website and enquiries, and set a date to make capabilities, a working enquiry route and a current year visible.',
  name_logo: 'Use one firm name and one logo on the website, LinkedIn and printed papers.',
  linkedin: 'Complete the company page and ask two leaders to keep a current profile. Paste the text here if you want it graded.',
  proposition: 'Write one sentence: whom you serve, what you solve, and the proof.',
  proof: 'List named clients you may mention, and write one short case with a result.',
  reputation: 'Ask two recent clients for a named comment you can publish.',
  track_record: 'Put the founding year, two milestones and one delivery proof on the About page.',
  visibility: 'After the foundations and the offer are clear, list the service searches buyers actually type, and check whether you appear.'
};

const ACTION_LABELS = {
  website: 'Do it with guidance',
  name_logo: 'Do it yourself',
  linkedin: 'Do it yourself',
  proposition: 'Expert-led',
  proof: 'Do it with guidance',
  reputation: 'Do it yourself',
  track_record: 'Do it with guidance',
  visibility: 'Do it with guidance'
};

const PLAN_PLACE = {
  website: 'Days 1–30: foundations',
  name_logo: 'Days 1–30: foundations',
  linkedin: 'Days 1–30: foundations',
  proposition: 'Days 31–60: clarity',
  proof: 'Days 31–60: clarity',
  reputation: 'Days 31–60: clarity',
  track_record: 'Days 31–60: clarity',
  visibility: 'Days 61–90: visibility'
};

function strengthSentence(row) {
  if (!row) return 'No assessed item stands out yet.';
  return `${row.name} is the strongest public item in this check (grade ${row.grade} of 3).`;
}

function gapSentence(row, assessedCount) {
  if (!assessedCount) return 'No items could be graded, so there is no scored gap yet.';
  if (!row) return 'No assessed item still has points to gain.';
  return `${row.name} is the largest assessed gap, with ${row.stillToGain} points still to gain.`;
}

function firstMoveSentence(row, assessedCount) {
  if (!assessedCount) {
    return 'Too little public evidence could be checked. Start with a working website, a consistent firm name, and a LinkedIn page a buyer can read.';
  }
  if (!row) return 'The assessed public items are already at full marks. Keep the evidence current.';
  return `Start with ${row.name}. ${FIRST_STEPS[row.id]} This follows the investment order: foundations first, then clarity, then visibility. ${row.stillToGain} points are still to gain on this item.`;
}

module.exports = {
  ITEM_WHY,
  FIRST_STEPS,
  ACTION_LABELS,
  PLAN_PLACE,
  strengthSentence,
  gapSentence,
  firstMoveSentence
};
