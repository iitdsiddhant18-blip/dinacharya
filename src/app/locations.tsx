import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import {
  ChevronLeft,
  Compass,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useLocations, type LocationWithMeta } from '@/hooks/use-locations';
import { useStatusBarStyle } from '@/hooks/use-status-bar';
import { locationRepo } from '@/repositories';
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  type GeofenceTriggerMode,
} from '@/services/geofence-service';
import {
  geofenceRuntime,
  type GeofenceRuntimeStatus,
} from '@/services/geofence-runtime';
import { themeTokens } from '@/theme/tokens';
import {
  formatCoordinatesLabel,
  formatGeofenceTriggerLabel,
} from '@/utils/phase5-ui-helpers';

const RADIUS_PRESETS = [100, 150, 300, 500, 1000] as const;
const TRIGGER_MODES: { key: GeofenceTriggerMode; label: string }[] = [
  { key: 'enter', label: 'On arrive' },
  { key: 'exit', label: 'On leave' },
  { key: 'both', label: 'Arrive & leave' },
];

export default function LocationsScreen() {
  const theme = useAppTheme();
  useStatusBarStyle(theme.statusBarSecondary);
  const insets = useSafeAreaInsets();

  const locations = useLocations();
  const [geoStatus, setGeoStatus] = useState<GeofenceRuntimeStatus>({
    foregroundGranted: false,
    backgroundGranted: false,
    activeRegionCount: 0,
    isRunning: false,
  });

  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [radiusInput, setRadiusInput] = useState(
    String(DEFAULT_GEOFENCE_RADIUS_METERS)
  );
  const [triggerMode, setTriggerMode] = useState<GeofenceTriggerMode>('enter');
  const [gpsLoading, setGpsLoading] = useState(false);

  const refreshStatus = useCallback(() => {
    geofenceRuntime
      .getStatus()
      .then(setGeoStatus)
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshStatus();
    }, [refreshStatus])
  );

  const openCreateModal = () => {
    setEditingId(null);
    setNameInput('');
    setAddressInput('');
    setLatInput('');
    setLngInput('');
    setRadiusInput(String(DEFAULT_GEOFENCE_RADIUS_METERS));
    setTriggerMode('enter');
    setModalVisible(true);
  };

  const openEditModal = (loc: LocationWithMeta) => {
    setEditingId(loc.id);
    setNameInput(loc.name);
    setAddressInput(loc.address ?? '');
    setLatInput(String(loc.lat));
    setLngInput(String(loc.lng));
    setRadiusInput(String(loc.radiusM));
    setTriggerMode(loc.triggerMode);
    setModalVisible(true);
  };

  const handleCaptureGps = async () => {
    if (gpsLoading) return;
    setGpsLoading(true);
    try {
      const coords = await geofenceRuntime.captureCurrentCoordinates();
      if (!coords) {
        Alert.alert(
          'Location permission needed',
          'Grant foreground location permission to capture your current GPS coordinates.'
        );
        return;
      }
      setLatInput(coords.latitude.toFixed(6));
      setLngInput(coords.longitude.toFixed(6));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    } catch (err) {
      Alert.alert(
        'GPS unavailable',
        err instanceof Error ? err.message : 'Unable to fetch current location.'
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSave = () => {
    const lat = Number.parseFloat(latInput.trim());
    const lng = Number.parseFloat(lngInput.trim());
    const radius = Number.parseInt(radiusInput.trim(), 10);

    try {
      if (editingId) {
        locationRepo.update(editingId, {
          name: nameInput,
          address: addressInput.trim() || null,
          latitude: lat,
          longitude: lng,
          radiusMeters: radius,
          triggerMode,
        });
      } else {
        locationRepo.create({
          name: nameInput,
          address: addressInput.trim() || null,
          latitude: lat,
          longitude: lng,
          radiusMeters: radius,
          triggerMode,
        });
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
      setModalVisible(false);
      void geofenceRuntime.syncGeofences().then(() => refreshStatus());
    } catch (err) {
      Alert.alert(
        'Invalid location details',
        err instanceof Error ? err.message : 'Please check name and coordinates.'
      );
    }
  };

  const handleDelete = (loc: LocationWithMeta) => {
    Alert.alert(
      'Delete saved location?',
      `Tasks linked to "${loc.name}" will remain active with no location trigger.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            locationRepo.softDelete(loc.id);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
              () => {}
            );
            void geofenceRuntime.syncGeofences().then(() => refreshStatus());
          },
        },
      ]
    );
  };

  const handleEnableGeofencing = async () => {
    const res = await geofenceRuntime.requestPermissions();
    if (!res.backgroundGranted) {
      Alert.alert(
        'Background location required',
        'To trigger reminders automatically when you arrive at or leave a saved place, allow "All the time" location access in Android Settings.'
      );
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {}
      );
    }
    refreshStatus();
  };

  return (
    <ScreenBackground variant="oliveDark">
      <SafeAreaView edges={['top']} style={styles.safe}>
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityLabel="Go back"
            accessibilityRole="button"
            activeOpacity={0.8}
            onPress={() => router.back()}
            style={[
              styles.backBtn,
              {
                backgroundColor: theme.colors.canvasDeep,
                borderColor: theme.colors.borderOnDark,
              },
            ]}
          >
            <ChevronLeft
              color={theme.colors.inkOnDark}
              size={22}
              strokeWidth={2}
            />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text
              style={[
                styles.title,
                {
                  color: theme.colors.inkOnDark,
                  fontFamily: theme.fonts.display,
                },
              ]}
            >
              Saved Locations
            </Text>
            <Text
              style={[
                styles.subtitle,
                { color: theme.colors.inkOnDarkMuted },
              ]}
            >
              {locations.length}{' '}
              {locations.length === 1 ? 'saved place' : 'saved places'} ·{' '}
              {geoStatus.activeRegionCount} active geofences
            </Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: 112 + insets.bottom },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <SurfaceCard style={styles.statusCard} tone="deep">
            <View style={styles.statusInfo}>
              <Navigation
                color={theme.colors.accent}
                size={18}
                strokeWidth={2.2}
              />
              <View style={styles.statusCopy}>
                <Text
                  style={[styles.statusTitle, { color: theme.colors.inkOnDark }]}
                >
                  {geoStatus.backgroundGranted
                    ? `Geofencing Ready (${geoStatus.activeRegionCount} linked)`
                    : 'Background Location Off'}
                </Text>
                <Text
                  style={[
                    styles.statusSub,
                    { color: theme.colors.inkOnDarkMuted },
                  ]}
                >
                  {geoStatus.backgroundGranted
                    ? 'Active places linked to open tasks monitor enter/exit events automatically.'
                    : 'Allow background location so Dinacharya notifies you when arriving or leaving saved places.'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              accessibilityLabel={
                geoStatus.backgroundGranted
                  ? 'Sync geofences now'
                  : 'Enable geofencing permissions'
              }
              accessibilityRole="button"
              activeOpacity={0.85}
              onPress={() => {
                if (geoStatus.backgroundGranted) {
                  void geofenceRuntime
                    .syncGeofences()
                    .then(() => refreshStatus());
                } else {
                  void handleEnableGeofencing();
                }
              }}
              style={[
                styles.statusBtn,
                { backgroundColor: theme.colors.accent },
              ]}
            >
              <Text
                style={[
                  styles.statusBtnText,
                  { color: theme.colors.inkOnAccent },
                ]}
              >
                {geoStatus.backgroundGranted ? 'Sync' : 'Enable'}
              </Text>
            </TouchableOpacity>
          </SurfaceCard>

          {locations.length === 0 ? (
            <SurfaceCard
              style={[styles.emptyCard, { borderColor: theme.colors.borderWarm }]}
              tone="cream"
            >
              <MapPin
                color={theme.colors.accent}
                size={28}
                strokeWidth={2}
              />
              <Text
                style={[
                  styles.emptyTitle,
                  {
                    color: theme.colors.inkPrimary,
                    fontFamily: theme.fonts.display,
                  },
                ]}
              >
                No Saved Places Yet
              </Text>
              <Text
                style={[
                  styles.emptyBody,
                  { color: theme.colors.inkSecondary },
                ]}
              >
                Add Home, Campus, Gym, or Grocery Store to attach location triggers to tasks.
              </Text>
              <TouchableOpacity
                accessibilityLabel="Add saved location"
                accessibilityRole="button"
                activeOpacity={0.85}
                onPress={openCreateModal}
                style={[
                  styles.emptyCta,
                  { backgroundColor: theme.colors.accent },
                ]}
              >
                <Plus
                  color={theme.colors.inkOnAccent}
                  size={18}
                  strokeWidth={2.4}
                />
                <Text
                  style={[
                    styles.emptyCtaText,
                    { color: theme.colors.inkOnAccent },
                  ]}
                >
                  Add Saved Place
                </Text>
              </TouchableOpacity>
            </SurfaceCard>
          ) : (
            <View style={styles.list}>
              {locations.map((loc) => (
                <SurfaceCard
                  key={loc.id}
                  style={[
                    styles.locationCard,
                    { borderColor: theme.colors.borderWarm },
                  ]}
                  tone="cream"
                >
                  <View style={styles.locTopRow}>
                    <View
                      style={[
                        styles.locIconWrap,
                        { backgroundColor: theme.colors.sandPill },
                      ]}
                    >
                      <MapPin
                        color={theme.colors.accent}
                        size={18}
                        strokeWidth={2.2}
                      />
                    </View>
                    <View style={styles.locMainCol}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.locName,
                          {
                            color: theme.colors.inkPrimary,
                            fontFamily: theme.fonts.display,
                          },
                        ]}
                      >
                        {loc.name}
                      </Text>
                      {loc.address ? (
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.locAddress,
                            { color: theme.colors.inkSecondary },
                          ]}
                        >
                          {loc.address}
                        </Text>
                      ) : null}
                    </View>
                    <TouchableOpacity
                      accessibilityLabel={`Edit ${loc.name}`}
                      accessibilityRole="button"
                      activeOpacity={0.8}
                      onPress={() => openEditModal(loc)}
                      style={styles.rowIconBtn}
                    >
                      <Pencil
                        color={theme.colors.inkPrimary}
                        size={16}
                        strokeWidth={2.2}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityLabel={`Delete ${loc.name}`}
                      accessibilityRole="button"
                      activeOpacity={0.8}
                      onPress={() => handleDelete(loc)}
                      style={styles.rowIconBtn}
                    >
                      <Trash2
                        color={theme.colors.danger}
                        size={17}
                        strokeWidth={2.2}
                      />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.locMetaRow}>
                    <View
                      style={[
                        styles.metaChip,
                        { backgroundColor: theme.colors.sandPill },
                      ]}
                    >
                      <Text
                        style={[
                          styles.metaChipText,
                          { color: theme.colors.inkPrimary },
                        ]}
                      >
                        {formatCoordinatesLabel(loc.lat, loc.lng)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.metaChip,
                        { backgroundColor: theme.colors.olivePillDark },
                      ]}
                    >
                      <Text
                        style={[
                          styles.metaChipText,
                          { color: theme.colors.inkOnDark },
                        ]}
                      >
                        {loc.radiusM}m ·{' '}
                        {formatGeofenceTriggerLabel(loc.triggerMode)}
                      </Text>
                    </View>
                  </View>
                </SurfaceCard>
              ))}
            </View>
          )}
        </ScrollView>

        <TouchableOpacity
          accessibilityLabel="Add new location"
          accessibilityRole="button"
          activeOpacity={0.85}
          onPress={openCreateModal}
          style={[
            styles.fab,
            {
              backgroundColor: theme.colors.accent,
              bottom: 24 + insets.bottom,
            },
          ]}
        >
          <Plus color={theme.colors.inkOnAccent} size={24} strokeWidth={2.5} />
        </TouchableOpacity>

        <Modal
          animationType="slide"
          onRequestClose={() => setModalVisible(false)}
          transparent
          visible={modalVisible}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalSheet,
                {
                  backgroundColor: theme.colors.cardCream,
                  borderColor: theme.colors.borderWarm,
                },
              ]}
            >
              <View style={styles.modalHeader}>
                <Text
                  style={[
                    styles.modalTitle,
                    {
                      color: theme.colors.inkPrimary,
                      fontFamily: theme.fonts.display,
                    },
                  ]}
                >
                  {editingId ? 'Edit Saved Place' : 'New Saved Place'}
                </Text>
                <TouchableOpacity
                  accessibilityLabel="Close location editor"
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={() => setModalVisible(false)}
                  style={styles.modalCloseBtn}
                >
                  <X color={theme.colors.inkPrimary} size={20} strokeWidth={2} />
                </TouchableOpacity>
              </View>

              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.modalForm}
              >
                <Text
                  style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}
                >
                  Place name
                </Text>
                <TextInput
                  accessibilityLabel="Location name"
                  maxLength={80}
                  onChangeText={setNameInput}
                  placeholder="Home, Campus, Gym..."
                  placeholderTextColor={theme.colors.inkSecondary}
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: theme.colors.sandPill,
                      color: theme.colors.inkPrimary,
                    },
                  ]}
                  value={nameInput}
                />

                <Text
                  style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}
                >
                  Address or label (optional)
                </Text>
                <TextInput
                  accessibilityLabel="Location address label"
                  onChangeText={setAddressInput}
                  placeholder="Neighborhood, landmark..."
                  placeholderTextColor={theme.colors.inkSecondary}
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: theme.colors.sandPill,
                      color: theme.colors.inkPrimary,
                    },
                  ]}
                  value={addressInput}
                />

                <TouchableOpacity
                  accessibilityLabel="Capture current GPS coordinates"
                  accessibilityRole="button"
                  activeOpacity={0.85}
                  disabled={gpsLoading}
                  onPress={() => {
                    void handleCaptureGps();
                  }}
                  style={[
                    styles.gpsBtn,
                    { backgroundColor: theme.colors.olivePillDark },
                  ]}
                >
                  <Compass
                    color={theme.colors.inkOnDark}
                    size={16}
                    strokeWidth={2.2}
                  />
                  <Text
                    style={[
                      styles.gpsBtnText,
                      { color: theme.colors.inkOnDark },
                    ]}
                  >
                    {gpsLoading ? 'Getting GPS fix...' : 'Use Current GPS'}
                  </Text>
                </TouchableOpacity>

                <View style={styles.coordsRow}>
                  <View style={styles.coordField}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: theme.colors.inkSecondary },
                      ]}
                    >
                      Latitude
                    </Text>
                    <TextInput
                      accessibilityLabel="Latitude"
                      keyboardType="numeric"
                      onChangeText={setLatInput}
                      placeholder="12.9716"
                      placeholderTextColor={theme.colors.inkSecondary}
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: theme.colors.sandPill,
                          color: theme.colors.inkPrimary,
                        },
                      ]}
                      value={latInput}
                    />
                  </View>

                  <View style={styles.coordField}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: theme.colors.inkSecondary },
                      ]}
                    >
                      Longitude
                    </Text>
                    <TextInput
                      accessibilityLabel="Longitude"
                      keyboardType="numeric"
                      onChangeText={setLngInput}
                      placeholder="77.5946"
                      placeholderTextColor={theme.colors.inkSecondary}
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: theme.colors.sandPill,
                          color: theme.colors.inkPrimary,
                        },
                      ]}
                      value={lngInput}
                    />
                  </View>
                </View>

                <Text
                  style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}
                >
                  Radius (50m – 5000m)
                </Text>
                <View style={styles.pillRow}>
                  {RADIUS_PRESETS.map((r) => {
                    const active = radiusInput.trim() === String(r);
                    return (
                      <Pressable
                        key={r}
                        accessibilityLabel={`Radius ${r} meters`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => setRadiusInput(String(r))}
                        style={[
                          styles.choicePill,
                          {
                            backgroundColor: active
                              ? theme.colors.olivePillDark
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.choicePillText,
                            {
                              color: active
                                ? theme.colors.inkOnDark
                                : theme.colors.inkPrimary,
                            },
                          ]}
                        >
                          {r}m
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text
                  style={[styles.fieldLabel, { color: theme.colors.inkSecondary }]}
                >
                  Trigger reminder
                </Text>
                <View style={styles.pillRow}>
                  {TRIGGER_MODES.map((opt) => {
                    const active = triggerMode === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        accessibilityLabel={`Trigger ${opt.label}`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => setTriggerMode(opt.key)}
                        style={[
                          styles.choicePill,
                          {
                            backgroundColor: active
                              ? theme.colors.accent
                              : theme.colors.sandPill,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.choicePillText,
                            {
                              color: active
                                ? theme.colors.inkOnAccent
                                : theme.colors.inkPrimary,
                            },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <TouchableOpacity
                  accessibilityLabel="Save location"
                  accessibilityRole="button"
                  activeOpacity={0.85}
                  onPress={handleSave}
                  style={[
                    styles.saveBtn,
                    { backgroundColor: theme.colors.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.saveBtnText,
                      { color: theme.colors.inkOnAccent },
                    ]}
                  >
                    {editingId ? 'Save Location' : 'Add Location'}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    paddingVertical: themeTokens.spacing.md,
  },
  backBtn: {
    width: themeTokens.touchTargetMin,
    height: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '500',
  },
  content: {
    paddingHorizontal: themeTokens.spacing.screenHorizontal,
    gap: 14,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 16,
  },
  statusInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  statusCopy: {
    flex: 1,
    gap: 2,
  },
  statusTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  statusSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  statusBtn: {
    minHeight: 40,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  emptyCta: {
    marginTop: 6,
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emptyCtaText: {
    fontSize: 14,
    fontWeight: '700',
  },
  list: {
    gap: 12,
  },
  locationCard: {
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  locTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  locIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locMainCol: {
    flex: 1,
    gap: 2,
  },
  locName: {
    fontSize: 18,
    fontWeight: '700',
  },
  locAddress: {
    fontSize: 12,
    fontWeight: '500',
  },
  rowIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaChip: {
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fab: {
    position: 'absolute',
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 22, 16, 0.56)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalSheet: {
    maxHeight: '85%',
    borderRadius: themeTokens.radius.card,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 21,
    fontWeight: '700',
  },
  modalCloseBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalForm: {
    gap: 10,
    paddingBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 4,
  },
  textInput: {
    minHeight: 46,
    borderRadius: themeTokens.radius.tile,
    paddingHorizontal: 14,
    fontSize: 14,
    fontWeight: '500',
  },
  gpsBtn: {
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  gpsBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  coordField: {
    flex: 1,
    gap: 4,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choicePill: {
    minHeight: 38,
    borderRadius: themeTokens.radius.pill,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choicePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  saveBtn: {
    marginTop: 10,
    minHeight: themeTokens.touchTargetMin,
    borderRadius: themeTokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
