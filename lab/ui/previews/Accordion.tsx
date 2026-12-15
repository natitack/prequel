import { Accordion } from '@workers/react-ui';
import ChevronDown from 'lucide-react/dist/esm/icons/chevron-down.mjs';

// The trigger ships no chevron; it turns with `group-data-[panel-open]:rotate-180`.
// A closed panel stays in the DOM, so in-page search can open its section.

function Chevron() {
  return (
    <ChevronDown
      size={16}
      className="shrink-0 transition-transform group-data-[panel-open]:rotate-180"
    />
  );
}

const QUESTIONS = [
  [
    'deploy',
    'When does a merged post go live?',
    'With the next production deploy, daily at 06:00 UTC.',
  ],
  ['draft', 'Who can see a draft?', 'Anyone on staging, under a banner; production leaves it out.'],
  ['feeds', 'Is there a feed?', 'RSS and Atom, both linked from the footer.'],
] as const;

/** The canonical use: one section open at a time. */
export function Default() {
  return (
    <div className="max-w-md">
      <Accordion defaultValue={['deploy']}>
        {QUESTIONS.map(([value, question, answer]) => (
          <Accordion.Item key={value} value={value}>
            <Accordion.Trigger>
              {question}
              <Chevron />
            </Accordion.Trigger>
            <Accordion.Panel>{answer}</Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </div>
  );
}

/** `multiple` lets several sections stay open. */
export function Multiple() {
  return (
    <div className="max-w-md">
      <Accordion multiple defaultValue={['deploy', 'feeds']}>
        {QUESTIONS.map(([value, question, answer]) => (
          <Accordion.Item key={value} value={value}>
            <Accordion.Trigger>
              {question}
              <Chevron />
            </Accordion.Trigger>
            <Accordion.Panel>{answer}</Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </div>
  );
}
