import { Fragment } from 'react';

/** Shows the owner's text: words between *stars* in the main colour, and line breaks as typed. */
export default function Rich({ text }) {
  return String(text).split('\n').map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line.split(/\*([^*]+)\*/).map((part, j) => (j % 2 ? <em key={j}>{part}</em> : part))}
    </Fragment>
  ));
}
