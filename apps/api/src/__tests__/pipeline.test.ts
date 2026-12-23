import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  KOLKATA_NAME_POOLS,
  buildFormalGrievanceEmail,
  detectCivicJurisdiction,
  estimateKolkataWardFromCoords,
  findBoroughByWard,
  generateFictitiousKolkataName,
  resolveAuthorityEmails,
} from '@civicly/shared';
import { buildApp } from '../app.js';
import { lookupExactKmcWard } from '../services/kmcWardLookup.js';

const SAMPLE_IMAGE_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Kolkata Civic Directory & Formatters', () => {
  it('maps every KMC ward 1..144 to a valid Borough I..XVI', () => {
    for (let ward = 1; ward <= 144; ward += 1) {
      const borough = findBoroughByWard(ward);
      expect(borough.wards).toContain(ward);
      expect(borough.civilEngineerEmail).toMatch(/^eec_br[ivx]+@kmcgov\.in$/);
    }
  });

  it('estimates Ward 63 / Borough VII near Park Street', () => {
    const est = estimateKolkataWardFromCoords(22.5513, 88.3526);
    expect(est.wardNumber).toBe(63);
    expect(est.borough.roman).toBe('VII');
  });

  it('resolves exact KMC ward polygons for Kolkata coordinates', () => {
    // Park Street / Camac Street -> Ward 63, Borough VII
    const parkStreet = lookupExactKmcWard(22.5513, 88.3526);
    expect(parkStreet.source).toBe('polygon');
    expect(parkStreet.withinKmcLimits).toBe(true);
    expect(parkStreet.wardNumber).toBe(63);
    expect(parkStreet.borough.roman).toBe('VII');

    // Gariahat / Ballygunge -> Ward 68, Borough VIII
    const gariahat = lookupExactKmcWard(22.5218, 88.3665);
    expect(gariahat.source).toBe('polygon');
    expect(gariahat.withinKmcLimits).toBe(true);
    expect(gariahat.wardNumber).toBe(68);
    expect(gariahat.borough.roman).toBe('VIII');
  });

  it('generates community-consistent Bengali, Marwari, Gujarati, Sindhi, and Muslim names', () => {
    for (let i = 0; i < 150; i += 1) {
      const full = generateFictitiousKolkataName();
      const [first, last] = full.split(' ');
      const matchingPool = KOLKATA_NAME_POOLS.find(
        (p) => p.firstNames.includes(first) && p.lastNames.includes(last),
      );
      expect(matchingPool).toBeDefined();
    }
  });

  it('routes Building complaints to dg_bldg@kmcgov.in + borough building engineer', () => {
    const emails = resolveAuthorityEmails('BUILDING', 68);
    expect(emails).toContain('mc@kmcgov.in');
    expect(emails).toContain('dg_bldg@kmcgov.in');
    expect(emails).toContain('ee_bldg_8@kmcgov.in');
  });

  it('detects and routes Greater Kolkata jurisdictions (BMC, NKDA, Howrah, North & South 24 Pgs)', () => {
    expect(
      detectCivicJurisdiction({ latitude: 22.5867, longitude: 88.417, locality: 'Salt Lake Sector II', pincode: '700091' }),
    ).toBe('BMC');
    expect(
      detectCivicJurisdiction({ latitude: 22.58, longitude: 88.475, locality: 'New Town Action Area I', pincode: '700156' }),
    ).toBe('NKDA');
    expect(
      detectCivicJurisdiction({ latitude: 22.585, longitude: 88.329, locality: 'Shibpur, Howrah', pincode: '711102' }),
    ).toBe('HMC');
    expect(
      detectCivicJurisdiction({ latitude: 22.722, longitude: 88.481, locality: 'Barasat', pincode: '700124' }),
    ).toBe('NORTH_24_PGS');
    expect(
      detectCivicJurisdiction({ latitude: 22.433, longitude: 88.431, locality: 'Sonarpur', pincode: '700150' }),
    ).toBe('SOUTH_24_PGS');

    expect(resolveAuthorityEmails('ROADS', 12, 'BMC')).toContain('bidhannagar.corporation@gmail.com');
    expect(resolveAuthorityEmails('ROADS', 1, 'NKDA')).toContain('helpdesk@nkda.in');
    expect(resolveAuthorityEmails('ROADS', 10, 'HMC')).toContain('citizen.care@myhmc.in');
    expect(resolveAuthorityEmails('ROADS', 1, 'NORTH_24_PGS')).toContain('dm-bar-wb@nic.in');
    expect(resolveAuthorityEmails('ROADS', 1, 'SOUTH_24_PGS')).toContain('dm-ali@nic.in');
  });
});

describe('Civicly API End-to-End (Guest, OTP, Analyze, Submit)', () => {
  it('supports guest alias login, photo report generation, and dry-run grievance submission', async () => {
    const tmpDir = path.join(os.tmpdir(), `civicly-test-${Date.now()}`);
    const app = await buildApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      aiProvider: 'heuristic',
      submissionMode: 'dry_run',
    });

    // 1. Guest login with fictitious name
    const guestResp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/guest',
      payload: { fictitiousName: 'Anirban Chatterjee' },
    });
    expect(guestResp.statusCode).toBe(201);
    const guestSession = guestResp.json();
    expect(guestSession.user.displayName).toBe('Anirban Chatterjee');
    expect(guestSession.user.isFictitiousName).toBe(true);

    // 2. Analyze captured photo
    const analyzeResp = await app.inject({
      method: 'POST',
      url: '/api/v1/reports/analyze',
      payload: {
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
        location: { latitude: 22.5218, longitude: 88.3665 },
        userNote: 'Overflowing garbage bin near Gariahat market',
      },
    });
    expect(analyzeResp.statusCode).toBe(200);
    const analysis = analyzeResp.json();
    expect(analysis.departmentCode).toBe('SWM');
    expect(analysis.suggestedLocation.wardNumber).toBe(68);

    // 3. Submit grievance
    const submitResp = await app.inject({
      method: 'POST',
      url: '/api/v1/grievances',
      headers: { Authorization: `Bearer ${guestSession.token}` },
      payload: {
        title: analysis.title,
        description: analysis.summary,
        departmentCode: analysis.departmentCode,
        complaintSubcategory: analysis.complaintSubcategory,
        severity: analysis.severity,
        location: analysis.suggestedLocation,
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
      },
    });
    expect(submitResp.statusCode).toBe(201);
    const grievance = submitResp.json();
    expect(grievance.trackingNumber).toMatch(/^KOL-\d{4}-[A-F0-9]{6}$/);
    expect(grievance.kmcPayload.wardNo).toBe(68);
    expect(grievance.kmcPayload.complainantName).toBe('Anirban Chatterjee');
    expect(grievance.status).toBe('simulated_dry_run');
    expect(grievance.whatsappMessage).toContain('GPS Coordinates:');
    expect(grievance.whatsappMessage).toContain('Photo Evidence:');
    expect(grievance.mailtoFallbackUrl).toMatch(/^mailto:/);

    // 3b. Verify persisted evidence photo is publicly retrievable
    const photoResp = await app.inject({
      method: 'GET',
      url: `/api/v1/grievances/${grievance.id}/photo`,
    });
    expect(photoResp.statusCode).toBe(200);
    expect(photoResp.headers['content-type']).toBe('image/png');

    // 3c. Verify public feed returns the submitted grievance & supports resolution updates
    const feedResp = await app.inject({
      method: 'GET',
      url: '/api/v1/feed',
    });
    expect(feedResp.statusCode).toBe(200);
    const feedBody = feedResp.json();
    expect(feedBody.total).toBe(1);
    expect(feedBody.unresolvedCount).toBe(1);
    expect(feedBody.items[0].id).toBe(grievance.id);
    expect(feedBody.items[0].resolutionStatus).toBe('unresolved');

    const resolveResp = await app.inject({
      method: 'PATCH',
      url: `/api/v1/grievances/${grievance.id}/resolution`,
      payload: {
        resolutionStatus: 'resolved',
        afterImageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
        note: 'Road patched and cleared',
      },
    });
    expect(resolveResp.statusCode).toBe(200);
    expect(resolveResp.json().item.resolutionStatus).toBe('resolved');
    expect(resolveResp.json().item.resolvedAt).toBeTruthy();
    expect(resolveResp.json().item.resolutionProof?.aiVerifiedCleared).toBe(true);

    // 3d. Verify runtime OAuth providers endpoint
    const providersResp = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/providers',
    });
    expect(providersResp.statusCode).toBe(200);
    expect(providersResp.json().guest.enabled).toBe(true);

    // 4. Verify formal email formatter produces valid KMC email
    const email = buildFormalGrievanceEmail(
      grievance.trackingNumber,
      grievance.kmcPayload,
      grievance.title,
      grievance.severity,
      true,
    );
    expect(email.to).toContain('mc@kmcgov.in');
    expect(email.to).toContain('eec_brviii@kmcgov.in');

    await app.close();
  });

  it('supports 6-digit OTP request & verification', async () => {
    const tmpDir = path.join(os.tmpdir(), `civicly-otp-${Date.now()}`);
    const app = await buildApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      otpDeliveryMode: 'console',
    });

    const reqResp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/otp/request',
      payload: { channel: 'phone', destination: '+919830011223' },
    });
    expect(reqResp.statusCode).toBe(200);
    const { devOtp } = reqResp.json();
    expect(devOtp).toMatch(/^\d{6}$/);

    const verifyResp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/otp/verify',
      payload: {
        channel: 'phone',
        destination: '+919830011223',
        code: devOtp,
        displayName: 'Agnish Ghosh',
      },
    });
    expect(verifyResp.statusCode).toBe(200);
    const session = verifyResp.json();
    expect(session.user.provider).toBe('otp');
    expect(session.user.displayName).toBe('Agnish Ghosh');

    await app.close();
  });

  it('notifies user that everything looks fine when no problem is detected', async () => {
    const tmpDir = path.join(os.tmpdir(), `civicly-noproblem-${Date.now()}`);
    const app = await buildApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      aiProvider: 'heuristic',
      submissionMode: 'dry_run',
    });

    const resp = await app.inject({
      method: 'POST',
      url: '/api/v1/reports/analyze',
      payload: {
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
        location: { latitude: 22.5513, longitude: 88.3526 },
      },
    });
    expect(resp.statusCode).toBe(200);
    const body = resp.json();
    expect(body.problemDetected).toBe(false);
    expect(body.noProblemMessage).toMatch(/everything looks fine/i);
    expect(body.title).toBe('');
    expect(body.suggestedLocation.wardNumber).toBe(63);

    await app.close();
  });

  it('strictly blocks offensive, hateful, and sexualized content from appearing on the feed', async () => {
    const tmpDir = path.join(os.tmpdir(), `civicly-mod-${Date.now()}`);
    const app = await buildApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      aiProvider: 'heuristic',
      submissionMode: 'dry_run',
    });

    // 1. Offensive custom guest alias rejected
    const badGuest = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/guest',
      payload: { fictitiousName: 'F*ck You Idiot' },
    });
    expect(badGuest.statusCode).toBe(422);

    // Valid guest session
    const goodGuest = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/guest',
      payload: { fictitiousName: 'Rohan Banerjee' },
    });
    expect(goodGuest.statusCode).toBe(201);
    const { token } = goodGuest.json();

    // 2. Sexualized note blocked at photo analysis stage
    const badAnalyze = await app.inject({
      method: 'POST',
      url: '/api/v1/reports/analyze',
      payload: {
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
        location: { latitude: 22.5513, longitude: 88.3526 },
        userNote: 'Check out these nudes and p0rn links here',
      },
    });
    expect(badAnalyze.statusCode).toBe(422);
    expect(badAnalyze.json().moderation.categories).toContain('sexual_content');

    // 3. Hate speech blocked at submission stage (never saved to feed)
    const badHateSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/grievances',
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        title: 'Broken road near Park Street',
        description: 'This area is ruined because we should kill all muslims and dalits right now.',
        departmentCode: 'ROADS',
        complaintSubcategory: 'Pothole / Damaged Carriageway',
        severity: 'high',
        location: { latitude: 22.5513, longitude: 88.3526 },
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
      },
    });
    expect(badHateSubmit.statusCode).toBe(422);
    expect(badHateSubmit.json().moderation.categories).toContain('hate_speech');

    // 4. Obfuscated profanity / abuse blocked at submission stage
    const badProfanitySubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/grievances',
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        title: 'M.a.d.a.r.c.h.o.d ward office never fixes anything',
        description: 'These f*cking b1tches at the corporation never repair the damaged asphalt road.',
        departmentCode: 'ROADS',
        complaintSubcategory: 'Pothole / Damaged Carriageway',
        severity: 'high',
        location: { latitude: 22.5513, longitude: 88.3526 },
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
      },
    });
    expect(badProfanitySubmit.statusCode).toBe(422);

    // Verify public feed is still 100% empty after all blocked attempts
    const emptyFeed = await app.inject({ method: 'GET', url: '/api/v1/feed' });
    expect(emptyFeed.statusCode).toBe(200);
    expect(emptyFeed.json().total).toBe(0);

    // 5. Legitimate civic report with words like "cracked", "sewer", "carcass", "grass" passes cleanly!
    const cleanSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/grievances',
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        title: 'Cracked asphalt and blocked sewer drain near Park Street',
        description:
          'Deep cracked pothole next to an overflowing sewer drain with overgrown grass and a dead animal carcass blocking pedestrians.',
        departmentCode: 'DRAINAGE',
        complaintSubcategory: 'Blocked Gully Pit / Roadside Drain',
        severity: 'high',
        location: { latitude: 22.5513, longitude: 88.3526 },
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
      },
    });
    expect(cleanSubmit.statusCode).toBe(201);
    expect(cleanSubmit.json().moderationStatus).toBe('approved');
    expect(cleanSubmit.json().feedVisible).toBe(true);

    const feedAfterClean = await app.inject({ method: 'GET', url: '/api/v1/feed' });
    expect(feedAfterClean.statusCode).toBe(200);
    expect(feedAfterClean.json().total).toBe(1);

    await app.close();
  });

  it('supports spatial duplicate detection, Me Too endorsement, community resolution, scorecards, SLA escalation, and voice transcription', async () => {
    const tmpDir = path.join(os.tmpdir(), `civicly-test-features-${Date.now()}`);
    const app = await buildApp({
      nodeEnv: 'test',
      dataDir: tmpDir,
      aiProvider: 'heuristic',
      submissionMode: 'dry_run',
    });

    const guest1 = (await app.inject({ method: 'POST', url: '/api/v1/auth/guest', payload: { fictitiousName: 'Suman Das' } })).json();
    const guest2 = (await app.inject({ method: 'POST', url: '/api/v1/auth/guest', payload: { fictitiousName: 'Rina Sen' } })).json();

    const submitResp = await app.inject({
      method: 'POST',
      url: '/api/v1/grievances',
      headers: { Authorization: `Bearer ${guest1.token}` },
      payload: {
        title: 'Waterlogging near Park Street crossing',
        description: 'Stagnant knee-deep rainwater blocking pedestrians near Park Street.',
        departmentCode: 'DRAINAGE',
        complaintSubcategory: 'Waterlogging / Stagnant Street Water',
        severity: 'high',
        location: { latitude: 22.5513, longitude: 88.3526 },
        imageBase64: SAMPLE_IMAGE_BASE64,
        mimeType: 'image/png',
      },
    });
    expect(submitResp.statusCode).toBe(201);
    const created = submitResp.json();

    // 1. Nearby duplicate detection within 100m
    const nearbyResp = await app.inject({
      method: 'GET',
      url: '/api/v1/grievances/nearby?lat=22.5515&lng=88.3527&departmentCode=DRAINAGE&radiusMeters=100',
    });
    expect(nearbyResp.statusCode).toBe(200);
    expect(nearbyResp.json().matches.length).toBe(1);
    expect(nearbyResp.json().matches[0].id).toBe(created.id);

    // 2. Me Too endorsement by second citizen
    const endorseResp = await app.inject({
      method: 'POST',
      url: `/api/v1/grievances/${created.id}/endorse`,
      headers: { Authorization: `Bearer ${guest2.token}` },
      payload: { note: 'Same waterlogging outside our gate too' },
    });
    expect(endorseResp.statusCode).toBe(200);
    expect(endorseResp.json().item.endorsementCount).toBe(2);

    // 3. Unverified resolve without photo should return 400
    const unverifiedResolve = await app.inject({
      method: 'PATCH',
      url: `/api/v1/grievances/${created.id}/resolution`,
      payload: { resolutionStatus: 'resolved' },
    });
    expect(unverifiedResolve.statusCode).toBe(400);

    // 4. Community confirmation (2 neighbors -> resolved)
    const c1 = await app.inject({
      method: 'PATCH',
      url: `/api/v1/grievances/${created.id}/resolution`,
      headers: { Authorization: `Bearer ${guest1.token}` },
      payload: { resolutionStatus: 'in_progress', action: 'confirm_resolved' },
    });
    expect(c1.statusCode).toBe(200);
    expect(c1.json().item.communityConfirmations).toBe(1);
    expect(c1.json().item.resolutionStatus).toBe('in_progress');

    const c2 = await app.inject({
      method: 'PATCH',
      url: `/api/v1/grievances/${created.id}/resolution`,
      headers: { Authorization: `Bearer ${guest2.token}` },
      payload: { resolutionStatus: 'resolved', action: 'confirm_resolved' },
    });
    expect(c2.statusCode).toBe(200);
    expect(c2.json().item.communityConfirmations).toBe(2);
    expect(c2.json().item.resolutionStatus).toBe('resolved');

    // 5. Scorecards endpoint
    const scorecardsResp = await app.inject({ method: 'GET', url: '/api/v1/scorecards' });
    expect(scorecardsResp.statusCode).toBe(200);
    const sc = scorecardsResp.json();
    expect(sc.summary.totalReports).toBe(1);
    expect(sc.summary.resolvedReports).toBe(1);
    expect(sc.wards.length).toBeGreaterThan(0);

    // 6. SLA escalation + RTI draft
    const escalateResp = await app.inject({
      method: 'POST',
      url: `/api/v1/grievances/${created.id}/escalate`,
      payload: {},
    });
    expect(escalateResp.statusCode).toBe(200);
    expect(escalateResp.json().escalationCount).toBe(1);
    expect(escalateResp.json().rtiDraftText).toContain('RIGHT TO INFORMATION ACT');

    // 7. Voice transcription (Bengali / Hindi / English)
    const voiceResp = await app.inject({
      method: 'POST',
      url: '/api/v1/reports/transcribe-voice',
      payload: {
        audioBase64: Buffer.from('fake-webm-audio-bytes-for-test').toString('base64'),
        mimeType: 'audio/webm',
        languageHint: 'bn',
      },
    });
    expect(voiceResp.statusCode).toBe(200);
    expect(voiceResp.json().formalEnglishText).toBeTruthy();
    expect(voiceResp.json().formalBengaliText).toBeTruthy();

    await app.close();
  });
});
