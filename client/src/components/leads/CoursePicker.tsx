import React, { useEffect, useState } from 'react';
import { OTHER_COURSE } from '../../utils/leadCourses';

type Props = {
  /** Our main courses (Website → Courses), in their order. */
  main: string[];
  value: string;
  onChange: (v: string) => void;
  ariaLabel?: string;
};

/** One course: a dropdown of our main courses, plus "Other…" which opens a text box. */
const CoursePicker: React.FC<Props> = ({ main, value, onChange, ariaLabel = 'Course' }) => {
  const isMain = (v: string) => main.some((m) => m.toLowerCase() === v.trim().toLowerCase());
  const [other, setOther] = useState(!!value && !isMain(value));
  useEffect(() => { if (value && !isMain(value)) setOther(true); }, [value, main]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!main.length) {
    return <input className="form-control" value={value} placeholder="Type the course name" aria-label={ariaLabel} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <div className="d-flex flex-column gap-1">
      <select className="form-select" aria-label={ariaLabel} value={other ? OTHER_COURSE : value}
        onChange={(e) => {
          const v = e.target.value;
          if (v === OTHER_COURSE) { setOther(true); onChange(''); } else { setOther(false); onChange(v); }
        }}>
        <option value="">Choose a course…</option>
        <optgroup label="Main courses">
          {main.map((c) => <option key={c} value={c}>{c}</option>)}
        </optgroup>
        <option value={OTHER_COURSE}>Other…</option>
      </select>
      {other && (
        <input className="form-control" value={value} placeholder="Type the course name" aria-label={`${ariaLabel} (other)`} autoFocus
          onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
};

export default CoursePicker;
