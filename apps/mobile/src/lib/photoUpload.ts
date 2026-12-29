import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { postForm } from './api';
import { UPLOAD_JPEG_QUALITY, UPLOAD_MAX_SIDE } from './photos';
import type { ClaimProof, Photo } from './types';

/**
 * Picking, preparing and uploading review photos: everything that differs
 * between iPhone, Android and the web lives in this one module.
 *
 * What gets uploaded is always a JPEG of at most 2048 px on the longer side
 * at quality 0.8, whatever the phone produced:
 *
 * 1. iOS picker: `preferredAssetRepresentationMode: Compatible` asks the
 *    system photo picker for the most compatible representation, so HEIC
 *    photos are handed over as JPEG already.
 * 2. Every platform: `preparePhoto` decodes the picked image with
 *    expo-image-manipulator (which reads HEIC on iOS and Android), bounded to
 *    2048 px while decoding (`maxWidth`/`maxHeight`, so a 48 MP photo never
 *    sits in memory at full size), and saves it as JPEG 0.8. The result has
 *    upright pixels and no EXIF (no GPS); the server strips metadata too.
 */

export interface PreparedPhoto {
  uri: string;
  width: number;
  height: number;
}

export type PickResult =
  | { status: 'picked'; assets: ImagePicker.ImagePickerAsset[] }
  | { status: 'canceled' }
  | { status: 'denied'; canAskAgain: boolean }
  | { status: 'unavailable' };

/**
 * The system photo picker. It needs no permission on iOS 14+ and Android
 * (the person chooses the photos in a system screen), so none is requested.
 */
export async function pickFromLibrary(limit: number): Promise<PickResult> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    orderedSelection: true,
    // We compress once, ourselves, in preparePhoto.
    quality: 1,
    exif: false,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return { status: 'canceled' };
  return { status: 'picked', assets: result.assets.slice(0, limit) };
}

/** The camera. Asks for camera access the first time it is used, not before. */
export async function takePhoto(): Promise<PickResult> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { status: 'denied', canAskAgain: permission.canAskAgain };
  try {
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (result.canceled) return { status: 'canceled' };
    return { status: 'picked', assets: result.assets.slice(0, 1) };
  } catch {
    // No camera (simulator, some tablets).
    return { status: 'unavailable' };
  }
}

/** Taking a photo needs a phone; the web offers the file picker only. */
export const canUseCamera = Platform.OS !== 'web';

/** Decode, bound to 2048 px and save as JPEG 0.8 (see the module comment). */
export async function preparePhoto(asset: Pick<ImagePicker.ImagePickerAsset, 'uri'>): Promise<PreparedPhoto> {
  const context = ImageManipulator.manipulate(asset.uri, { maxWidth: UPLOAD_MAX_SIDE, maxHeight: UPLOAD_MAX_SIDE });
  let image = await context.renderAsync();
  // Decoding should already have bounded it; make sure anyway.
  if (Math.max(image.width, image.height) > UPLOAD_MAX_SIDE) {
    const landscape = image.width >= image.height;
    context.resize(landscape ? { width: UPLOAD_MAX_SIDE, height: null } : { width: null, height: UPLOAD_MAX_SIDE });
    image = await context.renderAsync();
  }
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: UPLOAD_JPEG_QUALITY });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/**
 * Send one prepared JPEG to POST /v1/reviews/{id}/photos as the multipart
 * field `file`.
 *
 * - iPhone / Android: `fetch` is Expo's, which takes expo-file-system's `File`
 *   and refuses React Native's `{ uri, name, type }`.
 * - Web: the prepared image is a blob: or data: URL; read it into a Blob and
 *   append it with a file name.
 */
export async function uploadPhoto(reviewId: string, photo: PreparedPhoto): Promise<Photo> {
  return uploadJpeg<Photo>(`/v1/reviews/${encodeURIComponent(reviewId)}/photos`, photo);
}

/** Send one prepared JPEG as proof for a pending venue claim (same rules as review photos). */
export async function uploadClaimProof(claimId: string, photo: PreparedPhoto): Promise<ClaimProof> {
  return uploadJpeg<ClaimProof>(`/v1/me/claims/${encodeURIComponent(claimId)}/proofs`, photo);
}

/** Send one prepared JPEG as a photo published by the venue (owners and admins). */
export async function uploadOwnerPhoto(venueId: string, photo: PreparedPhoto): Promise<Photo> {
  return uploadJpeg<Photo>(`/v1/venues/${encodeURIComponent(venueId)}/owner-photos`, photo);
}

async function uploadJpeg<T>(path: string, photo: PreparedPhoto): Promise<T> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(photo.uri)).blob();
    form.append('file', blob, 'photo.jpg');
  } else {
    form.append('file', new File(photo.uri));
  }
  return postForm<T>(path, form);
}
