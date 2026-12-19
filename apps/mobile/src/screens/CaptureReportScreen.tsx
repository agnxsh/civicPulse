import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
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
  type Severity,
} from '@civicpulse/shared';
import { mobileApiClient } from '../lib/api';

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

export function CaptureReportScreen({ session, onSubmitted }: CaptureReportScreenProps) {
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [location, setLocation] = useState<GeoLocation | undefined>(undefined);
  const [locLabel, setLocLabel] = useState('ACQUIRING GPS & KMC WARD...');
  const [locBusy, setLocBusy] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noProblemNotice, setNoProblemNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [departmentCode, setDepartmentCode] = useState<KmcDepartmentCode>('ROADS');
  const [subcategory, setSubcategory] = useState(KMC_DEPARTMENTS.ROADS.subcategories[0]);
  const [severity, setSeverity] = useState<Severity>('medium');
  const [wardNumber, setWardNumber] = useState('46');
  const [landmark, setLandmark] = useState('');
  const [guestName, setGuestName] = useState(() => generateFictitiousKolkataName());
  const [preferEmailFallback, setPreferEmailFallback] = useState(false);
  const [receipt, setReceipt] = useState<GrievanceRecord | null>(null);

  const detectCurrentLocation = useCallback(async (): Promise<GeoLocation | undefined> => {
    setLocBusy(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocLabel('GPS DENIED // TAP TO RETRY OR EDIT WARD');
        return undefined;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy ?? undefined,
      };
      try {
        const resolved = await mobileApiClient.resolveLocation(coords);
        setLocation(resolved);
        if (resolved.wardNumber) setWardNumber(String(resolved.wardNumber));
        if (resolved.landmark) setLandmark(resolved.landmark);
        setLocLabel(
          `WARD ${resolved.wardNumber} [BR-${resolved.boroughRoman}] // ${resolved.landmark ?? resolved.locality ?? 'KOLKATA'}`,
        );
        return resolved;
      } catch {
        setLocation(coords);
        setLocLabel(`GPS LOCK // ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
        return coords;
      }
    } catch {
      setLocLabel('GPS TIMEOUT // TAP TO RETRY');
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
    const place = landmark.trim() || location?.locality || 'Kolkata';
    const dept = KMC_DEPARTMENTS[preset.departmentCode];
    setDepartmentCode(preset.departmentCode);
    setSubcategory(preset.subcategory);
    setSeverity(preset.severity);
    setTitle(`${preset.headlinePrefix} at ${place}`.slice(0, 140));
    setDescription(
      `On-site photographic evidence of ${preset.headlinePrefix.toLowerCase()} at ${place} (Ward ${parsedWard}, Borough ${borough.roman}). Kindly dispatch the ${dept.name} team for prompt inspection and repair.`,
    );
  };

  const analyzeCaptured = async (dataUrl: string) => {
    setPhotoDataUrl(dataUrl);
    setReceipt(null);
    setNoProblemNotice(null);
    setAnalyzing(true);
    setError(null);
    try {
      const freshLoc = location ?? (await detectCurrentLocation());
      const result = await mobileApiClient.analyzePhoto({
        imageBase64: dataUrl,
        mimeType: 'image/jpeg',
        location: freshLoc,
      });

      if (result.suggestedLocation) {
        setLocation(result.suggestedLocation);
        if (result.suggestedLocation.wardNumber) {
          setWardNumber(String(result.suggestedLocation.wardNumber));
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto-report generation failed');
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
        await analyzeCaptured(`data:image/jpeg;base64,${pic.base64}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to capture photo');
    }
  };

  const handlePickFromGallery = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.72,
    });
    if (!result.canceled && result.assets[0]?.base64) {
      await analyzeCaptured(`data:image/jpeg;base64,${result.assets[0].base64}`);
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
          addressText: location?.addressText,
          landmark: landmark || undefined,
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

  const reset = () => {
    setPhotoDataUrl(null);
    setReceipt(null);
    setNoProblemNotice(null);
    setError(null);
  };

  if (receipt) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.receiptCard}>
          <Text style={styles.receiptBadge}>{receipt.status.replace(/_/g, ' ').toUpperCase()}</Text>
          <Text style={styles.receiptTitle}>DISPATCH CONFIRMED</Text>
          <Text style={styles.receiptRef}>REF: {receipt.trackingNumber}</Text>
          <Text style={styles.metaText}>
            WARD {receipt.kmcPayload.wardNo} ({receipt.kmcPayload.borough}) //{' '}
            {receipt.kmcPayload.departmentName}
          </Text>
          <Text style={styles.metaText}>PREMISES: {receipt.kmcPayload.premisesOrLandmark}</Text>
          <Text style={styles.metaText}>
            ALIAS: {receipt.reporterDisplayName}
            {receipt.isFictitiousReporter ? ' [GUEST]' : ''}
          </Text>

          <Text style={styles.sectionHeader}>DELIVERY TRAIL (PORTAL &rarr; SMTP FALLBACK)</Text>
          {receipt.attempts.map((a, idx) => (
            <View key={`${a.channel}-${idx}`} style={styles.attemptCard}>
              <Text style={styles.attemptChannel}>
                {a.channel.toUpperCase()} — {a.success ? '[OK]' : '[FALLBACK]'}
              </Text>
              <Text style={styles.attemptMsg}>{a.message}</Text>
              {a.fallbackReason && <Text style={styles.attemptReason}>{a.fallbackReason}</Text>}
            </View>
          ))}

          <Pressable
            style={styles.amberBtn}
            onPress={() => void Linking.openURL(receipt.whatsappDeepLink)}
          >
            <Text style={styles.amberBtnText}>
              RELAY TO KMC WHATSAPP ({KOLKATA_CIVIC_CONTACTS.kmcWhatsAppDisplay})
            </Text>
          </Pressable>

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
          <ActivityIndicator color="#f59e0b" />
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={styles.center}>
          <Text style={styles.permTitle}>OPTICS PERMISSION REQUIRED</Text>
          <Text style={styles.permBody}>
            Grant camera access so CivicPulse can photograph Kolkata civic issues and compile a KMC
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
              <Text style={styles.gpsPill} numberOfLines={2}>
                {locBusy ? 'LOCKING GPS & WARD POLYGON...' : locLabel}
              </Text>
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
            {locBusy ? 'RESOLVING GPS...' : 'GPS LOCK // WARD'}
          </Text>
        </Pressable>
        <Pressable style={styles.retakeBtn} onPress={reset}>
          <Text style={styles.retakeText}>RETAKE</Text>
        </Pressable>
      </View>

      {analyzing ? (
        <View style={styles.analyzingBox}>
          <ActivityIndicator color="#f59e0b" />
          <Text style={styles.analyzingText}>INSPECTING EVIDENCE &amp; KMC WARD...</Text>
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
                placeholder="Street, premises no., or landmark"
                placeholderTextColor="#71717a"
              />
            </View>
          </View>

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
              PORTAL &rarr; FALLBACK SMTP: {emails.join(', ')}
            </Text>
            <View style={[styles.row, { justifyContent: 'space-between', marginTop: 8 }]}>
              <Text style={styles.routingMeta}>BYPASS PORTAL (DIRECT EMAIL)</Text>
              <Switch
                value={preferEmailFallback}
                onValueChange={setPreferEmailFallback}
                trackColor={{ false: '#27272a', true: '#dc2626' }}
                thumbColor={preferEmailFallback ? '#fbbf24' : '#ffffff'}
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
    backgroundColor: 'rgba(5, 5, 7, 0.88)',
    borderWidth: 1,
    borderColor: '#f59e0b',
    paddingHorizontal: 12,
    paddingVertical: 7,
    maxWidth: '96%',
  },
  gpsPill: {
    color: '#fbbf24',
    fontSize: 11,
    textAlign: 'center',
    fontWeight: '700',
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
    borderTopColor: '#f59e0b',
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
    borderColor: '#f59e0b',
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
    borderColor: '#f59e0b',
    padding: 16,
  },
  analyzingText: { fontSize: 12, color: '#fbbf24', fontWeight: '700', fontFamily: MONO },
  formCard: {
    backgroundColor: '#0a0a0e',
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#f59e0b',
  },
  noticeBox: {
    backgroundColor: '#450a0a',
    borderColor: '#ef4444',
    borderWidth: 2,
    padding: 12,
    gap: 4,
  },
  noticeTitle: { fontSize: 12, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  noticeBody: { fontSize: 11, color: '#ffffff', fontFamily: MONO },
  presetChip: {
    borderWidth: 1,
    borderColor: '#f59e0b',
    backgroundColor: '#000000',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  presetChipText: { fontSize: 10, fontWeight: '700', color: '#fbbf24', fontFamily: MONO },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fbbf24',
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
  deptPillActive: { borderColor: '#fbbf24', backgroundColor: '#f59e0b' },
  deptPillText: { fontSize: 11, color: '#e4e4e7', fontWeight: '700', fontFamily: MONO },
  deptPillTextActive: { fontSize: 11, color: '#000000', fontWeight: '800', fontFamily: MONO },
  routingBox: {
    backgroundColor: '#18080a',
    borderColor: '#ef4444',
    borderWidth: 1,
    padding: 12,
  },
  routingTitle: { fontSize: 12, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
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
    backgroundColor: '#f59e0b',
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
    borderColor: '#f59e0b',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#000000',
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#fbbf24', fontWeight: '700', fontSize: 11, fontFamily: MONO },
  receiptCard: {
    backgroundColor: '#0a0a0e',
    padding: 16,
    gap: 10,
    borderWidth: 2,
    borderColor: '#f59e0b',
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
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    fontFamily: MONO,
    letterSpacing: 1.2,
  },
  receiptRef: { fontSize: 13, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  metaText: { fontSize: 12, color: '#e4e4e7', fontFamily: MONO },
  sectionHeader: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fbbf24',
    marginTop: 6,
    fontFamily: MONO,
  },
  attemptCard: {
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#52525b',
    padding: 10,
  },
  attemptChannel: { fontSize: 11, fontWeight: '800', color: '#fbbf24', fontFamily: MONO },
  attemptMsg: { fontSize: 11, color: '#ffffff', marginTop: 2, fontFamily: MONO },
  attemptReason: { fontSize: 10, color: '#fca5a5', marginTop: 2, fontFamily: MONO },
  errorText: { color: '#fca5a5', fontSize: 11, fontWeight: '700', fontFamily: MONO },
});
