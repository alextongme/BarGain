// The sample listings' photos: real people's for-sale shots from Flickr, under
// Creative Commons licenses, resized and kept in public/images/listings/.
// Each license asks for a credit, so every photo carries one, and the listing
// page shows it under the photo on screen. listingPhotos.json is keyed by the
// listing's photo set; each entry is in gallery order, the first being the
// card image.
const PHOTOS = require('./listingPhotos.json');

function photosFor(set) {
  const photos = PHOTOS[set];
  if (!photos || !photos.length) throw new Error(`No photos for listing photo set "${set}"`);
  return {
    images: photos.map(p => p.src),
    photoCredits: photos.map(({ src, ...credit }) => credit),
  };
}

module.exports = { photosFor, PHOTOS };
