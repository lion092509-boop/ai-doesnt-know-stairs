import React from 'react';
import { Landmark, Trees, Umbrella, type LucideIcon } from 'lucide-react';
import type { BfPlace } from '../utils/bfPlaces';
import { placePhotoUrl, plainIntro, type PlaceMedia } from '../utils/placeMedia';

const iconFor = (place: BfPlace): LucideIcon =>
  place.isIndoor ? Landmark : /해수욕장|워터파크/.test(place.cat) ? Umbrella : Trees;

interface PhotoProps {
  place: BfPlace;
  media?: PlaceMedia;
  /** 사진 자료를 받는 중인지, 못 받았는지. 못 받은 것을 '사진이 없다'고 적지 않는다. */
  state?: 'loading' | 'ready' | 'failed';
  onRetry?: () => void;
}

export const PlacePhoto: React.FC<PhotoProps> = ({ place, media, state = 'ready', onRetry }) => {
  if (media?.photo) {
    return <img src={placePhotoUrl(media.photo)} alt={`${place.name} 사진`} className={`map-place-photo ${media.whole ? 'whole' : ''}`} />;
  }
  const Icon = iconFor(place);
  return (
    <div className="map-place-photo is-empty">
      <Icon size={36} strokeWidth={1.4} aria-hidden="true" />
      <span>{state === 'loading' ? '사진을 받는 중이에요' : state === 'failed' ? '사진을 받지 못했어요' : '아직 사진이 없어요'}</span>
      {state === 'failed' && onRetry && <button type="button" onClick={onRetry}>다시 받기</button>}
    </div>
  );
};

export const PlaceText: React.FC<{ place: BfPlace; media?: PlaceMedia }> = ({ place, media }) => (
  <p className="map-place-intro">{media?.text || place.climb?.intro || plainIntro(place)}</p>
);

const Out: React.FC<{ href?: string; children: React.ReactNode }> = ({ href, children }) =>
  href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <>{children}</>;

export const PlaceSource: React.FC<{ media?: PlaceMedia }> = ({ media }) => {
  if (!media || (!media.photo && !media.text)) return null;
  return (
    <p className="photo-credit">
      {media.photo && (
        <>
          사진: <Out href={media.photoUrl}>{media.author || 'Wikimedia Commons'}</Out>
          {media.license && <>, <Out href={media.licenseUrl}>{media.license}</Out></>}. {media.whole ? '크기만 줄임' : '크기를 줄이고 잘라 씀'}{' '}
        </>
      )}
      {media.text && (
        <>
          설명: {media.textFrom === 'wiki' ? <><Out href={media.textUrl}>위키백과</Out>, CC BY-SA 4.0. 앞부분만 씀</> : '한국관광공사. 앞부분만 씀'}
        </>
      )}
    </p>
  );
};
