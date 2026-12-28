import React from 'react';
import type { BfPlace } from '../utils/bfPlaces';
import { confirmedFacilities } from '../utils/placeMedia';

export const FacilityTags: React.FC<{ flags: BfPlace['flags'] }> = ({ flags }) => {
  const { yes, ask } = confirmedFacilities(flags);
  return (
    <div className="bf-flag-row">
      {yes.map((text) => <span key={text} className="bf-flag yes">{text}</span>)}
      {ask.length > 0 && <span className="bf-flag-ask">{`기록 없음: ${ask.join(", ")}. 가기 전에 물어보세요`}</span>}
    </div>
  );
};
