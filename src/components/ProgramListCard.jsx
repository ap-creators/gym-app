import { useRef } from 'react';
import { normalizeProgramCategories, programLevelIndex } from '../lib/programOptions.js';
import { isSwipe, pressStart } from '../lib/tapOrSwipe.js';
import { ProgramStatusIcon } from './ProgramStatusIcon.jsx';

/** Shared accessible program card: the whole card opens the program, the tags also scroll sideways. */
export function ProgramListCard({ program, onOpen, status = null }) {
  const categories = normalizeProgramCategories(program.categories);
  const duration = program.details?.duration || program.sourcePayload?.details?.duration || program.sourcePayload?.duration || '';
  const place = program.trainingPlace || '';
  const difficulty = programLevelIndex(program.level);
  const hasFirstRow = Boolean(place || categories.length);
  const hasSecondRow = Boolean(duration || program.level);
  // The tag strip lies over the card's button so that it can scroll: a tap on it opens the
  // program as well (#272), a finger that slid the strip sideways only scrolled it.
  const tagPress = useRef(null);
  const openFromTags = (event) => {
    const start = tagPress.current;
    tagPress.current = null;
    if (!isSwipe(start, pressStart(event))) onOpen(program.id);
  };
  return <article className={`catalog-program-card program-list-unified-card${status ? ' my-program-card' : ''}`}>
    <button className="program-list-card-open" type="button" onClick={() => onOpen(program.id)} aria-label={`Открыть программу «${program.name}»`} />
    <span className={`catalog-program-cover${program.coverUrl ? ' catalog-program-cover-image' : ' catalog-program-placeholder'}`} aria-hidden="true">
      {program.coverUrl ? <img src={program.coverUrl} alt="" loading="lazy" /> : <span className="catalog-placeholder-icon" />}
    </span>
    <span className="catalog-program-card-copy">
      <span className="program-list-card-heading">
        <strong>{program.name}</strong>
        {status && <ProgramStatusIcon tone={status.tone} label={status.label} />}
      </span>
      {hasFirstRow && <span className="catalog-program-card-meta program-list-tag-scroll" role="region" tabIndex={0} aria-label={`Теги программы «${program.name}». Прокрутите по горизонтали`}
        onPointerDown={(event) => { tagPress.current = pressStart(event); }} onClick={openFromTags}>
        {place && <span className="catalog-program-tag program-list-tag-key">{place}</span>}
        {categories.map(category => <span className="catalog-program-tag" key={category}>{category}</span>)}
      </span>}
      {hasSecondRow && <span className="program-list-difficulty-row">
        {duration && <span className="catalog-program-tag program-list-tag-key">{duration}</span>}
        {(difficulty > 0 || program.level) && (difficulty
          ? <span className={`catalog-program-difficulty level-${difficulty}`} title={program.level} aria-label={`Сложность: ${program.level}, ${difficulty} из 5`}>
            {Array.from({ length: 5 }, (_, index) => <i key={index} className={index < difficulty ? 'filled' : ''} />)}
          </span>
          : <span className="catalog-program-tag">{program.level}</span>)}
      </span>}
    </span>
  </article>;
}
