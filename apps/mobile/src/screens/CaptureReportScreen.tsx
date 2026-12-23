import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import {
  KMC_DEPARTMENTS,
  KOLKATA_CIVIC_CONTACTS,
  findBoroughByWard,
  generateFictitiousKolkataName,
  resolveAuthorityEmails,
  type AuthSession,
  type GeoLocation,
  type GrievanceRecord,
  type KmcDepartmentCode,
  type NearbyDuplicateMatch,
  type Severity,
} from '@civicly/shared';
import { mobileApiClient } from '../lib/api';
import {
  enqueueMobileOfflineReport,
  listMobileOfflineQueue,
  removeMobileOfflineReport,
} from '../lib/offlineQueue';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

interface CaptureReportScreenProps {
  session: AuthSession | null;
  onSubmitted: (record: GrievanceRecord) => void;
}

interface QuickPreset {
  label: string;
  departmentCode: KmcDepartmentCode;
  subcategory: string;
  severity: Severity;
  headlinePrefix: string;
}

const QUICK_PRESETS: QuickPreset[] = [
  {
    label: 'POTHOLE / ROAD',
    departmentCode: 'ROADS',
    subcategory: 'Pothole / Damaged Carriageway',
    severity: 'high',
    headlinePrefix: 'Deep pothole / damaged carriageway',
  },
  {
    label: 'GARBAGE VAT',
    departmentCode: 'SWM',
    subcategory: 'Overflowing Garbage Vat / Compactor',
    severity: 'medium',
    headlinePrefix: 'Unattended garbage accumulation',
  },
  {
    label: 'WATERLOGGING',
    departmentCode: 'DRAINAGE',
    subcategory: 'Waterlogging / Stagnant Street Water',
    severity: 'high',
    headlinePrefix: 'Blocked drain / waterlogging',
  },
  {
    label: 'STREETLIGHT',
    departmentCode: 'LIGHTING',
    subcategory: 'Non-Functional Streetlight',
    severity: 'medium',
    headlinePrefix: 'Non-functional streetlight',
  },
  {
    label: 'PIPE LEAK',
    departmentCode: 'WATER',
    subcategory: 'Burst / Leaking Water Pipeline',
    severity: 'high',
    headlinePrefix: 'Leaking / burst water pipeline',
  },
  {
    label: 'EXPOSED WIRES',
    departmentCode: 'POWER',
    subcategory: 'Low-Hanging / Tangled Overhead Cables',
    severity: 'critical',
    headlinePrefix: 'Hazardous exposed electrical wiring',
  },
  {
    label: 'FALLEN TREE',
    departmentCode: 'PARKS',
    subcategory: 'Fallen Tree / Hazardous Hanging Branch',
    severity: 'high',
    headlinePrefix: 'Fallen tree / hazardous branch',
  },
];

function formatNativeAddress(geo?: Location.LocationGeocodedAddress): {
  streetAddress?: string;
  locality?: string;
  pincode?: string;
} {
  if (!geo) return {};
  const streetPart =
    geo.streetNumber && geo.street
      ? `${geo.streetNumber}, ${geo.street}`
      : geo.street || geo.name || undefined;
  const locality = geo.district || geo.subregion || geo.city || undefined;
  const pincode = geo.postalCode && /^\d{6}$/.test(geo.postalCode) ? geo.postalCode : undefined;
  const parts = [streetPart, locality, geo.city, geo.region, pincode].filter(
    (p, i, arr) => Boolean(p) && arr.indexOf(p) === i,
  );
  return {
    streetAddress: parts.length > 0 ? parts.join(', ') : undefined,
    locality,
    pincode,
  };
}

export function CaptureReportScreen({ session, onSubmitted }: CaptureReportScreenProps) {
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoLocalUri, setPhotoLocalUri] = useState<string | null>(null);
  const [location, setLocation] = useState<GeoLocation | undefined>(undefined);
  const [locHeader, setLocHeader] = useState('ACQUIRING GPS & KMC WARD...');
  const [locBusy, setLocBusy] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noProblemNotice, setNoProblemNotice] = useState<string | null>(null);
  const [nearbyDuplicates, setNearbyDuplicates] = useState<NearbyDuplicateMatch[]>([]);
  const [offlineCount, setOfflineCount] = useState(0);

  const syncOfflineQueue = useCallback(async () => {
    const queued = await listMobileOfflineQueue();
    setOfflineCount(queued.length);
    for (const item of queued) {
      try {
        const loc = item.location ?? { latitude: 22.5656, longitude: 88.3516 };
        const ai = await mobileApiClient.analyzePhoto({
          imageBase64: item.imageBase64,
          mimeType: 'image/jpeg',
          location: loc,
        });
        const created = await mobileApiClient.submitGrievance({
          title: item.title || ai.title || 'Offline civic grievance',
          description: item.description || ai.summary || 'Synced from mobile offline queue.',
          departmentCode: item.departmentCode || ai.departmentCode,
          complaintSubcategory: item.complaintSubcategory || ai.complaintSubcategory,
          severity: item.severity || ai.severity,
          location: loc,
          imageBase64: item.imageBase64,
          mimeType: 'image/jpeg',
          preferEmailFallback: false,
        });
        await removeMobileOfflineReport(item.id);
        onSubmitted(created);
      } catch {
        // Keep in queue for next retry
      }
    }
    const remaining = await listMobileOfflineQueue();
    setOfflineCount(remaining.length);
  }, [onSubmitted]);

  useEffect(() => {
    void syncOfflineQueue();
  }, [syncOfflineQueue]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [departmentCode, setDepartmentCode] = useState<KmcDepartmentCode>('ROADS');
  const [subcategory, setSubcategory] = useState(KMC_DEPARTMENTS.ROADS.subcategories[0]);
  const [severity, setSeverity] = useState<Severity>('medium');
  const [wardNumber, setWardNumber] = useState('46');
  const [streetAddress, setStreetAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [guestName, setGuestName] = useState(() => generateFictitiousKolkataName());
  const [preferEmailFallback, setPreferEmailFallback] = useState(false);
  const [receipt, setReceipt] = useState<GrievanceRecord | null>(null);

  const detectCurrentLocation = useCallback(async (): Promise<GeoLocation | undefined> => {
    setLocBusy(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocHeader('GPS DENIED // TAP TO RETRY OR EDIT WARD');
        return undefined;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      // Use native iOS CLGeocoder / Android Geocoder for street-number accuracy alongside KMC 144-ward polygon
      const nativeGeo = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      })
        .then((arr) => formatNativeAddress(arr[0]))
        .catch(() => ({} as ReturnType<typeof formatNativeAddress>));

      const coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy ?? undefined,
        ...nativeGeo,
      };

      try {
        const resolved = await mobileApiClient.resolveLocation(coords);
        setLocation(resolved);
        if (resolved.wardNumber) setWardNumber(String(resolved.wardNumber));
        if (resolved.streetAddress || resolved.addressText) {
          setStreetAddress(resolved.streetAddress || resolved.addressText || '');
        }
        if (resolved.landmark) setLandmark(resolved.landmark);
        setLocHeader(
          `WARD ${resolved.wardNumber} [BR-${resolved.boroughRoman}]${resolved.wardMatchSource === 'polygon' ? ' • EXACT' : ''}`,
        );
        return resolved;
      } catch {
        setLocation(coords);
        if (coords.streetAddress) setStreetAddress(coords.streetAddress);
        setLocHeader(`GPS LOCK // ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
        return coords;
      }
    } catch {
      setLocHeader('GPS TIMEOUT // TAP TO RETRY');
      return undefined;
    } finally {
      setLocBusy(false);
    }
  }, []);

  useEffect(() => {
    void detectCurrentLocation();
  }, [detectCurrentLocation]);

  const applyPreset = (preset: QuickPreset) => {
    const parsedWard = Math.min(144, Math.max(1, Number.parseInt(wardNumber, 10) || 46));
    const borough = findBoroughByWard(parsedWard);
    const place = landmark.trim() || streetAddress.trim() || location?.locality || 'Kolkata';
    const dept = KMC_DEPARTMENTS[preset.departmentCode];
    setDepartmentCode(preset.departmentCode);
    setSubcategory(preset.subcategory);
    setSeverity(preset.severity);
    setTitle(`${preset.headlinePrefix} at ${place}`.slice(0, 140));
    setDescription(
      `On-site photographic evidence of ${preset.headlinePrefix.toLowerCase()} at ${streetAddress || place} (Ward ${parsedWard}, Borough ${borough.roman}). Kindly dispatch the ${dept.name} team for prompt inspection and repair.`,
    );
  };

  const analyzeCaptured = async (
    dataUrl: string,
    localUri?: string,
    overrideLocation?: GeoLocation,
    skipLiveFallback = false,
  ) => {
    setPhotoDataUrl(dataUrl);
    setPhotoLocalUri(localUri ?? null);
    setReceipt(null);
    setNoProblemNotice(null);
    setAnalyzing(true);
    setError(null);
    try {
      const freshLoc = skipLiveFallback
        ? overrideLocation
        : (overrideLocation ?? location ?? (await detectCurrentLocation()));
      const result = await mobileApiClient.analyzePhoto({
        imageBase64: dataUrl,
        mimeType: 'image/jpeg',
        location: freshLoc,
      });

      if (freshLoc && result.suggestedLocation) {
        setLocation(result.suggestedLocation);
        if (result.suggestedLocation.wardNumber) {
          setWardNumber(String(result.suggestedLocation.wardNumber));
        }
        if (result.suggestedLocation.streetAddress || result.suggestedLocation.addressText) {
          setStreetAddress(
            result.suggestedLocation.streetAddress || result.suggestedLocation.addressText || '',
          );
        }
        if (result.suggestedLocation.landmark) {
          setLandmark(result.suggestedLocation.landmark);
        }
      }

      setDepartmentCode(result.departmentCode);
      setSubcategory(result.complaintSubcategory);
      setSeverity(result.severity);

      if (result.problemDetected === false) {
        const msg =
          result.noProblemMessage ??
          "Everything looks fine — there's no problem detected. Please enter things manually.";
        setNoProblemNotice(msg);
        setTitle('');
        setDescription('');
        Alert.alert('NO PROBLEM DETECTED', msg);
      } else {
        setTitle(result.title);
        setDescription(result.summary);
      }
      setNearbyDuplicates(result.nearbyDuplicates ?? []);
    } catch (err) {
      await enqueueMobileOfflineReport({
        imageBase64: dataUrl,
        location: overrideLocation ?? location,
      });
      const queued = await listMobileOfflineQueue();
      setOfflineCount(queued.length);
      setError(
        err instanceof Error
          ? `${err.message} — Saved to Offline Queue (${queued.length})`
          : 'Saved to Offline Queue for auto-sync.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleTakePicture = async () => {
    if (!cameraRef.current) return;
    try {
      const pic = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.72,
      });
      if (pic?.base64) {
        await analyzeCaptured(`data:image/jpeg;base64,${pic.base64}`, pic.uri);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture photo');
    }
  };

  const handlePickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Photo library permission is required to choose a past photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.72,
      exif: true,
    });
    const asset = result.assets?.[0];
    if (!result.canceled && asset?.base64) {
      let exifLocation: GeoLocation | undefined;
      const exif = asset.exif as Record<string, unknown> | undefined;
      const rawLat = typeof exif?.GPSLatitude === 'number' ? exif.GPSLatitude : undefined;
      const rawLng = typeof exif?.GPSLongitude === 'number' ? exif.GPSLongitude : undefined;
      if (rawLat !== undefined && rawLng !== undefined) {
        const lat = exif?.GPSLatitudeRef === 'S' ? -Math.abs(rawLat) : rawLat;
        const lng = exif?.GPSLongitudeRef === 'W' ? -Math.abs(rawLng) : rawLng;
        const nativeGeo = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng })
          .then((arr) => formatNativeAddress(arr[0]))
          .catch(() => ({} as ReturnType<typeof formatNativeAddress>));
        exifLocation = await mobileApiClient
          .resolveLocation({ latitude: lat, longitude: lng, ...nativeGeo })
          .catch(() => ({ latitude: lat, longitude: lng, ...nativeGeo }));
        if (exifLocation) {
          setLocation(exifLocation);
          if (exifLocation.wardNumber) setWardNumber(String(exifLocation.wardNumber));
          if (exifLocation.streetAddress || exifLocation.addressText) {
            setStreetAddress(exifLocation.streetAddress || exifLocation.addressText || '');
          }
          if (exifLocation.landmark) setLandmark(exifLocation.landmark);
        }
      }
      if (!exifLocation) {
        setLocation(undefined);
        setStreetAddress('');
        setLandmark('');
        setError('No GPS metadata found in this photo (live GPS was not used). Enter street/ward below.');
      }
      await analyzeCaptured(`data:image/jpeg;base64,${asset.base64}`, asset.uri, exifLocation, true);
    }
  };

  const handleSubmit = async () => {
    if (!photoDataUrl) return;
    if (title.trim().length < 5) {
      setError('ENTER PROBLEM HEADLINE (OR TAP A QUICK-FILL VECTOR ABOVE).');
      return;
    }
    if (description.trim().length < 20) {
      setError('ENTER DESCRIPTION OF AT LEAST 20 CHARACTERS.');
      return;
    }

    setSubmitting(true);
    setError(null);
    const wardNum = Math.min(144, Math.max(1, Number.parseInt(wardNumber, 10) || 46));
    const borough = findBoroughByWard(wardNum);

    try {
      const record = await mobileApiClient.submitGrievance({
        title: title.trim(),
        description: description.trim(),
        departmentCode,
        complaintSubcategory: subcategory,
        severity,
        location: {
          latitude: location?.latitude ?? 22.5656,
          longitude: location?.longitude ?? 88.3516,
          streetAddress: streetAddress.trim() || undefined,
          addressText: streetAddress.trim() || location?.addressText,
          landmark: landmark.trim() || undefined,
          locality: location?.locality,
          pincode: location?.pincode,
          wardNumber: wardNum,
          boroughRoman: borough.roman,
          wardMatchSource: location?.wardMatchSource,
          withinKmcLimits: location?.withinKmcLimits,
        },
        imageBase64: photoDataUrl,
        mimeType: 'image/jpeg',
        reporterOverrideName: !session ? guestName : undefined,
        preferEmailFallback,
      });
      setReceipt(record);
      onSubmitted(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Grievance submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNativeSharePhoto = async (record: GrievanceRecord) => {
    const message = record.whatsappMessage || `${record.title} (${record.trackingNumber})`;
    try {
      await Share.share({
        title: `KMC Grievance ${record.trackingNumber}`,
        message,
        ...(Platform.OS === 'ios' && photoLocalUri ? { url: photoLocalUri } : {}),
      });
    } catch {
      void Linking.openURL(record.whatsappDeepLink);
    }
  };

  const reset = () => {
    setPhotoDataUrl(null);
    setPhotoLocalUri(null);
    setReceipt(null);
    setNoProblemNotice(null);
    setError(null);
  };

  if (receipt) {
    const anySucceeded = receipt.attempts.some((a) => a.success);
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.receiptCard}>
          <Text style={styles.receiptBadge}>{receipt.status.replace(/_/g, ' ').toUpperCase()}</Text>
          <Text style={styles.receiptTitle}>
            {anySucceeded ? 'CONFIRMATION // DISPATCHED' : 'CONFIRMATION // REPORT LOGGED'}
          </Text>
          <Text style={styles.receiptRef}>REF: {receipt.trackingNumber}</Text>
          {photoDataUrl && <Image source={{ uri: photoDataUrl }} style={styles.receiptThumb} />}
          <Text style={styles.metaText}>
            ADDRESS: {receipt.location.streetAddress || receipt.kmcPayload.communicationAddress}
          </Text>
          <Text style={styles.metaText}>
            GPS: {receipt.location.latitude.toFixed(6)}, {receipt.location.longitude.toFixed(6)}
          </Text>
          <Text style={styles.metaText}>
            WARD {receipt.kmcPayload.wardNo} ({receipt.kmcPayload.borough}) //{' '}
            {receipt.kmcPayload.departmentName}
          </Text>
          <Text style={styles.metaText}>PREMISES: {receipt.kmcPayload.premisesOrLandmark}</Text>
          <Text style={styles.metaText}>
            ALIAS: {receipt.reporterDisplayName}
            {receipt.isFictitiousReporter ? ' [GUEST]' : ''}
          </Text>

          <Text style={styles.sectionHeader}>DELIVERY TRAIL (PORTAL &rarr; EMAIL)</Text>
          {receipt.attempts.map((a, idx) => (
            <View key={`${a.channel}-${idx}`} style={styles.attemptCard}>
              <Text style={styles.attemptChannel}>
                {a.channel.toUpperCase()} — {a.success ? '[DELIVERED]' : '[USE BACKUP BELOW]'}
              </Text>
              <Text style={styles.attemptMsg}>{a.message}</Text>
              {a.fallbackReason && <Text style={styles.attemptReason}>{a.fallbackReason}</Text>}
            </View>
          ))}

          <Pressable style={styles.amberBtn} onPress={() => void handleNativeSharePhoto(receipt)}>
            <Text style={styles.amberBtnText}>SHARE PHOTO + GPS TO WHATSAPP</Text>
          </Pressable>

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => void Linking.openURL(receipt.whatsappDeepLink)}
          >
            <Text style={styles.secondaryBtnText}>
              KMC WHATSAPP ({KOLKATA_CIVIC_CONTACTS.kmcWhatsAppDisplay})
            </Text>
          </Pressable>

          {receipt.mailtoFallbackUrl && (
            <Pressable
              style={styles.redBtn}
              onPress={() => void Linking.openURL(receipt.mailtoFallbackUrl!)}
            >
              <Text style={styles.redBtnText}>SEND VIA EMAIL APP</Text>
            </Pressable>
          )}

          <Pressable style={styles.secondaryBtn} onPress={reset}>
            <Text style={styles.secondaryBtnText}>NEW CAPTURE</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  if (!photoDataUrl) {
    if (!permission) {
      return (
        <View style={styles.center}>
          <ActivityIndicator color="#10b981" />
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.center}>
          <Text style={styles.permTitle}>OPTICS PERMISSION REQUIRED</Text>
          <Text style={styles.permBody}>
            Grant camera access so Civicly can photograph Kolkata civic issues and compile a KMC
            grievance packet.
          </Text>
          <Pressable style={styles.amberBtn} onPress={requestPermission}>
            <Text style={styles.amberBtnText}>GRANT CAMERA ACCESS</Text>
          </Pressable>
          <Pressable style={styles.secondaryBtn} onPress={handlePickFromGallery}>
            <Text style={styles.secondaryBtnText}>LOAD FROM GALLERY</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.cameraWrapper}>
        <CameraView ref={cameraRef} style={styles.camera} facing={facing}>
          <View style={styles.cameraOverlayTop}>
            <Pressable style={styles.gpsPillBtn} onPress={() => void detectCurrentLocation()}>
              <Text style={styles.gpsPill} numberOfLines={1}>
                {locBusy ? 'LOCKING GPS & STREET ADDRESS...' : locHeader}
              </Text>
              {(location?.streetAddress || location?.addressText) && (
                <Text style={styles.gpsStreetText} numberOfLines={2}>
                  {location.streetAddress || location.addressText}
                </Text>
              )}
              {location && (
                <Text style={styles.gpsCoordsText}>
                  {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}
                </Text>
              )}
            </Pressable>
          </View>

          <View style={styles.crosshairBox}>
            <View style={styles.crosshair} />
          </View>

          <View style={styles.cameraOverlayBottom}>
            <Pressable style={styles.cameraActionBtn} onPress={handlePickFromGallery}>
              <Text style={styles.cameraActionText}>GALLERY</Text>
            </Pressable>
            <Pressable style={styles.shutterBtn} onPress={handleTakePicture}>
              <Text style={styles.shutterText}>SNAP</Text>
            </Pressable>
            <Pressable
              style={styles.cameraActionBtn}
              onPress={() => setFacing((cur) => (cur === 'back' ? 'front' : 'back'))}
            >
              <Text style={styles.cameraActionText}>FLIP</Text>
            </Pressable>
          </View>
        </CameraView>
      </View>
    );
  }

  const parsedWard = Math.min(144, Math.max(1, Number.parseInt(wardNumber, 10) || 46));
  const borough = findBoroughByWard(parsedWard);
  const emails = resolveAuthorityEmails(departmentCode, parsedWard);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Image source={{ uri: photoDataUrl }} style={styles.previewImage} />
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Pressable style={styles.secondaryBtn} onPress={() => void detectCurrentLocation()}>
          <Text style={styles.secondaryBtnText}>
            {locBusy ? 'RESOLVING GPS...' : 'GPS LOCK // ADDRESS'}
          </Text>
        </Pressable>
        <Pressable style={styles.retakeBtn} onPress={reset}>
          <Text style={styles.retakeText}>RETAKE</Text>
        </Pressable>
      </View>

      {analyzing ? (
        <View style={styles.analyzingBox}>
          <ActivityIndicator color="#10b981" />
          <Text style={styles.analyzingText}>INSPECTING EVIDENCE &amp; STREET ADDRESS...</Text>
        </View>
      ) : (
        <View style={styles.formCard}>
          {noProblemNotice && (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeTitle}>NOTICE // EVERYTHING LOOKS FINE</Text>
              <Text style={styles.noticeBody}>{noProblemNotice}</Text>
            </View>
          )}

          {error && <Text style={styles.errorText}>{error}</Text>}

          {offlineCount > 0 && (
            <Pressable style={styles.secondaryBtn} onPress={() => void syncOfflineQueue()}>
              <Text style={styles.secondaryBtnText}>
                SYNC {offlineCount} OFFLINE QUEUED REPORT(S)
              </Text>
            </Pressable>
          )}

          {nearbyDuplicates.length > 0 && (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeTitle}>
                {nearbyDuplicates.length} NEARBY UNRESOLVED REPORT(S)
              </Text>
              <Text style={styles.noticeBody}>
                {nearbyDuplicates[0].title} ({nearbyDuplicates[0].distanceMeters}m away ·{' '}
                {nearbyDuplicates[0].endorsementCount} affected)
              </Text>
              <Pressable
                style={[styles.amberBtn, { marginTop: 8 }]}
                onPress={async () => {
                  try {
                    const res = await mobileApiClient.endorseGrievance(nearbyDuplicates[0].id, {
                      mimeType: 'image/jpeg',
                    });
                    Alert.alert(
                      'ENDORSED',
                      `${res.item.trackingNumber} now has ${res.item.endorsementCount} citizen(s) affected.`,
                    );
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Could not endorse');
                  }
                }}
              >
                <Text style={styles.amberBtnText}>ME TOO / ENDORSE EXISTING</Text>
              </Pressable>
            </View>
          )}

          <Text style={styles.label}>QUICK-FILL PROBLEM VECTOR</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 2 }}>
            <View style={styles.row}>
              {QUICK_PRESETS.map((preset) => (
                <Pressable
                  key={preset.label}
                  onPress={() => applyPreset(preset)}
                  style={styles.presetChip}
                >
                  <Text style={styles.presetChipText}>{preset.label}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          {!session && (
            <View>
              <Text style={styles.label}>GUEST FICTITIOUS ALIAS</Text>
              <View style={styles.row}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={guestName}
                  onChangeText={setGuestName}
                  placeholderTextColor="#71717a"
                />
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => setGuestName(generateFictitiousKolkataName())}
                >
                  <Text style={styles.secondaryBtnText}>RAND</Text>
                </Pressable>
              </View>
            </View>
          )}

          <Text style={styles.label}>EXACT STREET ADDRESS</Text>
          <TextInput
            style={styles.input}
            value={streetAddress}
            onChangeText={setStreetAddress}
            placeholder="Street no., road, locality, Kolkata PIN"
            placeholderTextColor="#71717a"
          />

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>
                WARD {location?.wardMatchSource === 'polygon' ? '[EXACT]' : '[1-144]'}
              </Text>
              <TextInput
                style={styles.input}
                value={wardNumber}
                onChangeText={setWardNumber}
                keyboardType="number-pad"
                placeholderTextColor="#71717a"
              />
            </View>
            <View style={{ flex: 2 }}>
              <Text style={styles.label}>PREMISES / LANDMARK</Text>
              <TextInput
                style={styles.input}
                value={landmark}
                onChangeText={setLandmark}
                placeholder="Nearest crossing or landmark"
                placeholderTextColor="#71717a"
              />
            </View>
          </View>

          <Text style={styles.label}>PROBLEM HEADLINE</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="Enter headline manually or tap quick-fill"
            placeholderTextColor="#71717a"
          />

          <Text style={styles.label}>KMC DEPARTMENT</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 4 }}>
            <View style={styles.row}>
              {Object.values(KMC_DEPARTMENTS).map((dept) => (
                <Pressable
                  key={dept.code}
                  onPress={() => {
                    setDepartmentCode(dept.code);
                    setSubcategory(dept.subcategories[0]);
                  }}
                  style={[
                    styles.deptPill,
                    departmentCode === dept.code && styles.deptPillActive,
                  ]}
                >
                  <Text
                    style={
                      departmentCode === dept.code ? styles.deptPillTextActive : styles.deptPillText
                    }
                  >
                    {dept.code}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          <Text style={styles.label}>FORMAL DESCRIPTION</Text>
          <TextInput
            style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
            multiline
            value={description}
            onChangeText={setDescription}
            placeholder="Describe the civic problem (min 20 chars)..."
            placeholderTextColor="#71717a"
          />

          <View style={styles.routingBox}>
            <Text style={styles.routingTitle}>
              BOROUGH {borough.roman} // WARD {parsedWard}
            </Text>
            <Text style={styles.routingMeta}>
              PORTAL &rarr; FALLBACK EMAIL: {emails.join(', ')}
            </Text>
            <View style={[styles.row, { justifyContent: 'space-between', marginTop: 8 }]}>
              <Text style={styles.routingMeta}>BYPASS PORTAL (DIRECT EMAIL)</Text>
              <Switch
                value={preferEmailFallback}
                onValueChange={setPreferEmailFallback}
                trackColor={{ false: '#27272a', true: '#dc2626' }}
                thumbColor={preferEmailFallback ? '#34d399' : '#ffffff'}
              />
            </View>
          </View>

          <Pressable style={styles.redBtn} onPress={handleSubmit} disabled={submitting}>
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.redBtnText}>TRANSMIT GRIEVANCE NOW</Text>
            )}
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 14 },
  permTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
    fontFamily: MONO,
    letterSpacing: 1,
  },
  permBody: { fontSize: 12, color: '#a1a1aa', textAlign: 'center', fontFamily: MONO },
  cameraWrapper: { flex: 1, backgroundColor: '#000000' },
  camera: { flex: 1, justifyContent: 'space-between' },
  cameraOverlayTop: { paddingTop: 14, paddingHorizontal: 14, alignItems: 'center' },
  gpsPillBtn: {
    backgroundColor: 'rgba(5, 5, 7, 0.9)',
    borderWidth: 1,
    borderColor: '#10b981',
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: '100%',
    gap: 2,
  },
  gpsPill: {
    color: '#34d399',
    fontSize: 11,
    textAlign: 'center',
    fontWeight: '800',
    fontFamily: MONO,
  },
  gpsStreetText: {
    color: '#ffffff',
    fontSize: 11,
    textAlign: 'center',
    fontFamily: MONO,
  },
  gpsCoordsText: {
    color: '#a1a1aa',
    fontSize: 9,
    textAlign: 'center',
    fontFamily: MONO,
  },
  crosshairBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  crosshair: {
    width: 84,
    height: 84,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.55)',
  },
  cameraOverlayBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: 24,
    paddingTop: 14,
    backgroundColor: 'rgba(0,0,0,0.85)',
    borderTopWidth: 1,
    borderTopColor: '#10b981',
  },
  cameraActionBtn: {
    borderWidth: 1,
    borderColor: '#ffffff',
    backgroundColor: '#09090d',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  cameraActionText: { color: '#ffffff', fontWeight: '800', fontSize: 11, fontFamily: MONO },
  shutterBtn: {
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#dc2626',
    paddingHorizontal: 28,
    paddingVertical: 14,
  },
  shutterText: {
    color: '#ffffff',
    fontWeight: '800',
    fontSize: 14,
    fontFamily: MONO,
    letterSpacing: 2,
  },
  previewImage: {
    width: '100%',
    height: 210,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#10b981',
  },
  receiptThumb: {
    width: '100%',
    height: 150,
    borderWidth: 1,
    borderColor: '#10b981',
    backgroundColor: '#000000',
  },
  retakeBtn: {
    borderWidth: 1,
    borderColor: '#ef4444',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#450a0a',
  },
  retakeText: { color: '#fca5a5', fontWeight: '800', fontSize: 11, fontFamily: MONO },
  analyzingBox: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: '#0a0a0e',
    borderWidth: 1,
    borderColor: '#10b981',
    padding: 16,
  },
  analyzingText: { fontSize: 12, color: '#34d399', fontWeight: '700', fontFamily: MONO },
  formCard: {
    backgroundColor: '#0a0a0e',
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#10b981',
  },
  noticeBox: {
    backgroundColor: '#450a0a',
    borderColor: '#ef4444',
    borderWidth: 2,
    padding: 12,
    gap: 4,
  },
  noticeTitle: { fontSize: 12, fontWeight: '800', color: '#34d399', fontFamily: MONO },
  noticeBody: { fontSize: 11, color: '#ffffff', fontFamily: MONO },
  presetChip: {
    borderWidth: 1,
    borderColor: '#10b981',
    backgroundColor: '#000000',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  presetChipText: { fontSize: 10, fontWeight: '700', color: '#34d399', fontFamily: MONO },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: '#34d399',
    fontFamily: MONO,
    letterSpacing: 1,
  },
  input: {
    borderWidth: 1,
    borderColor: '#52525b',
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
    color: '#ffffff',
    backgroundColor: '#000000',
    fontFamily: MONO,
  },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  deptPill: {
    borderWidth: 1,
    borderColor: '#52525b',
    backgroundColor: '#000000',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  deptPillActive: { borderColor: '#34d399', backgroundColor: '#10b981' },
  deptPillText: { fontSize: 11, color: '#e4e4e7', fontWeight: '700', fontFamily: MONO },
  deptPillTextActive: { fontSize: 11, color: '#000000', fontWeight: '800', fontFamily: MONO },
  routingBox: {
    backgroundColor: '#18080a',
    borderColor: '#ef4444',
    borderWidth: 1,
    padding: 12,
  },
  routingTitle: { fontSize: 12, fontWeight: '800', color: '#34d399', fontFamily: MONO },
  routingMeta: { fontSize: 10, color: '#e4e4e7', marginTop: 2, fontFamily: MONO },
  redBtn: {
    backgroundColor: '#dc2626',
    borderWidth: 2,
    borderColor: '#ef4444',
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  redBtnText: {
    color: '#ffffff',
    fontWeight: '800',
    fontSize: 12,
    fontFamily: MONO,
    letterSpacing: 1.5,
  },
  amberBtn: {
    backgroundColor: '#10b981',
    borderWidth: 2,
    borderColor: '#ffffff',
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  amberBtnText: {
    color: '#000000',
    fontWeight: '800',
    fontSize: 12,
    fontFamily: MONO,
    letterSpacing: 1,
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: '#10b981',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#000000',
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#34d399', fontWeight: '700', fontSize: 11, fontFamily: MONO },
  receiptCard: {
    backgroundColor: '#0a0a0e',
    padding: 16,
    gap: 10,
    borderWidth: 2,
    borderColor: '#10b981',
  },
  receiptBadge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#ef4444',
    backgroundColor: '#450a0a',
    color: '#fca5a5',
    fontSize: 10,
    fontWeight: '800',
    fontFamily: MONO,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  receiptTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#ffffff',
    fontFamily: MONO,
    letterSpacing: 1,
  },
  receiptRef: { fontSize: 13, fontWeight: '800', color: '#34d399', fontFamily: MONO },
  metaText: { fontSize: 12, color: '#e4e4e7', fontFamily: MONO },
  sectionHeader: {
    fontSize: 10,
    fontWeight: '800',
    color: '#34d399',
    marginTop: 6,
    fontFamily: MONO,
  },
  attemptCard: {
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#52525b',
    padding: 10,
  },
  attemptChannel: { fontSize: 11, fontWeight: '800', color: '#34d399', fontFamily: MONO },
  attemptMsg: { fontSize: 11, color: '#ffffff', marginTop: 2, fontFamily: MONO },
  attemptReason: { fontSize: 10, color: '#fca5a5', marginTop: 2, fontFamily: MONO },
  errorText: { color: '#fca5a5', fontSize: 11, fontWeight: '700', fontFamily: MONO },
});
