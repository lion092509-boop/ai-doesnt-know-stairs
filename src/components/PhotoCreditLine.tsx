import React from 'react';
import { photoCredit } from '../utils/photoCredits';

/** Author and licence of a place photo, linked to its page on Wikimedia Commons. */
export const PhotoCreditLine: React.FC<{ spotId: string }> = ({ spotId }) => {
  const credit = photoCredit(spotId);
  if (!credit) return null;
  return (
    <p className="photo-credit">
      사진: <a href={credit.source} target="_blank" rel="noopener noreferrer">{credit.author || 'Wikimedia Commons'}</a>
      {credit.license && ', '}
      {credit.license && (credit.license_url ? (
        <a href={credit.license_url} target="_blank" rel="noopener noreferrer">{credit.license}</a>
      ) : credit.license)}
      . 크기를 줄이고 잘라 씀
    </p>
  );
};
