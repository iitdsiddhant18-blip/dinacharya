'use no memo';
/** @jsxImportSource react */

import React from 'react';
import { FlexWidget, TextWidget, type WidgetRepresentation } from 'react-native-android-widget';
import type { TodayWidgetSnapshot } from '@/services/widget-snapshot-service';
import {
  buildWidgetTaskDeepLink,
  resolveWidgetPriorityColor,
  truncateWidgetTitle,
  WIDGET_ACTION_COMPLETE_TASK,
  WIDGET_NEW_TASK_DEEP_LINK,
} from '@/utils/share-widget-helpers';

export interface DinacharyaTodayWidgetProps {
  snapshot: TodayWidgetSnapshot;
  variant?: 'light' | 'dark';
}

const LIGHT_PALETTE = {
  bg: '#ECE9DD',
  card: '#F4F2E8',
  border: '#D6D2C2',
  ink: '#1A1E17',
  muted: '#4F5648',
  pillBg: '#D4D0C2',
  accent: '#FF5D22',
  accentInk: '#1A1E17',
  danger: '#C94A38',
  badgeMint: '#74B49B',
} as const;

const DARK_PALETTE = {
  bg: '#1C2019',
  card: '#292E25',
  border: '#3E4539',
  ink: '#F4F2E8',
  muted: '#D2D6C8',
  pillBg: '#3E4539',
  accent: '#FF5D22',
  accentInk: '#1A1E17',
  danger: '#E57363',
  badgeMint: '#74B49B',
} as const;

export function DinacharyaTodayWidget({
  snapshot,
  variant = 'light',
}: DinacharyaTodayWidgetProps) {
  const p = variant === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
  const remainingHidden = Math.max(0, snapshot.openCount - snapshot.topTasks.length);

  return (
    <FlexWidget
      accessibilityLabel="Open Dinacharya Today"
      clickAction="OPEN_APP"
      style={{
        width: 'match_parent',
        height: 'match_parent',
        backgroundColor: p.bg,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: p.border,
        padding: 14,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget
        style={{
          width: 'match_parent',
          flexDirection: 'column',
        }}
      >
        {/* Header Row */}
        <FlexWidget
          style={{
            width: 'match_parent',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
          }}
        >
          <FlexWidget
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <FlexWidget
              style={{
                flexDirection: 'column',
              }}
            >
              <TextWidget
                text="DINACHARYA"
                style={{
                  fontSize: 10,
                  fontWeight: '700',
                  letterSpacing: 0.8,
                  color: p.muted,
                }}
              />
              <TextWidget
                text={snapshot.dateLabel}
                style={{
                  fontSize: 15,
                  fontWeight: '700',
                  color: p.ink,
                }}
              />
            </FlexWidget>

            <FlexWidget
              style={{
                backgroundColor: p.pillBg,
                borderRadius: 999,
                paddingHorizontal: 8,
                paddingVertical: 3,
                marginLeft: 10,
              }}
            >
              <TextWidget
                text={`${snapshot.openCount} open`}
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: p.ink,
                }}
              />
            </FlexWidget>

            {snapshot.overdueCount > 0 ? (
              <FlexWidget
                style={{
                  backgroundColor: p.danger,
                  borderRadius: 999,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  marginLeft: 6,
                }}
              >
                <TextWidget
                  text={`${snapshot.overdueCount} late`}
                  style={{
                    fontSize: 11,
                    fontWeight: '700',
                    color: '#FAF8F1',
                  }}
                />
              </FlexWidget>
            ) : null}
          </FlexWidget>

          <FlexWidget
            accessibilityLabel="Add new task"
            clickAction="OPEN_URI"
            clickActionData={{ uri: WIDGET_NEW_TASK_DEEP_LINK }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: p.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <TextWidget
              text="+"
              style={{
                fontSize: 20,
                fontWeight: '700',
                color: p.accentInk,
              }}
            />
          </FlexWidget>
        </FlexWidget>

        {/* Task List */}
        {snapshot.topTasks.length === 0 ? (
          <FlexWidget
            style={{
              width: 'match_parent',
              backgroundColor: p.card,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: p.border,
              padding: 14,
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <TextWidget
              text="All clear for today"
              style={{
                fontSize: 14,
                fontWeight: '700',
                color: p.ink,
              }}
            />
            <TextWidget
              text={
                snapshot.completedTodayCount > 0
                  ? `${snapshot.completedTodayCount} completed today`
                  : 'Tap + to add a task'
              }
              style={{
                fontSize: 12,
                color: p.muted,
                marginTop: 4,
              }}
            />
          </FlexWidget>
        ) : (
          <FlexWidget
            style={{
              width: 'match_parent',
              flexDirection: 'column',
            }}
          >
            {snapshot.topTasks.map((task) => (
              <FlexWidget
                key={task.id}
                style={{
                  width: 'match_parent',
                  backgroundColor: p.card,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: p.border,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  marginBottom: 6,
                  flexDirection: 'row',
                  alignItems: 'center',
                }}
              >
                <FlexWidget
                  accessibilityLabel={`Complete ${task.title}`}
                  clickAction={WIDGET_ACTION_COMPLETE_TASK}
                  clickActionData={{ taskId: task.id }}
                  style={{
                    width: 28,
                    height: 28,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <FlexWidget
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 9,
                      borderWidth: 2,
                      borderColor: resolveWidgetPriorityColor(task.priority),
                    }}
                  />
                </FlexWidget>

                <FlexWidget
                  accessibilityLabel={`Open ${task.title}`}
                  clickAction="OPEN_URI"
                  clickActionData={{ uri: buildWidgetTaskDeepLink(task.id) }}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginLeft: 6,
                  }}
                >
                  <FlexWidget style={{ flex: 1 }}>
                    <TextWidget
                      text={truncateWidgetTitle(task.title, 36)}
                      maxLines={1}
                      truncate="END"
                      style={{
                        fontSize: 13,
                        fontWeight: '600',
                        color: p.ink,
                      }}
                    />
                  </FlexWidget>

                  <TextWidget
                    text={task.timeLabel}
                    maxLines={1}
                    style={{
                      fontSize: 11,
                      fontWeight: '600',
                      color: task.isOverdue ? p.danger : p.muted,
                      marginLeft: 8,
                    }}
                  />
                </FlexWidget>
              </FlexWidget>
            ))}
          </FlexWidget>
        )}
      </FlexWidget>

      {/* Footer Summary */}
      <FlexWidget
        style={{
          width: 'match_parent',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 4,
        }}
      >
        <TextWidget
          text={
            remainingHidden > 0
              ? `+${remainingHidden} more open today`
              : `${snapshot.completedTodayCount} done today`
          }
          style={{
            fontSize: 11,
            fontWeight: '600',
            color: p.muted,
          }}
        />
        <FlexWidget
          style={{
            backgroundColor: p.badgeMint,
            borderRadius: 999,
            paddingHorizontal: 8,
            paddingVertical: 2,
          }}
        >
          <TextWidget
            text="Today"
            style={{
              fontSize: 10,
              fontWeight: '700',
              color: '#1A1E17',
            }}
          />
        </FlexWidget>
      </FlexWidget>
    </FlexWidget>
  );
}

export function renderDinacharyaTodayWidget(
  snapshot: TodayWidgetSnapshot
): WidgetRepresentation {
  return {
    light: <DinacharyaTodayWidget snapshot={snapshot} variant="light" />,
    dark: <DinacharyaTodayWidget snapshot={snapshot} variant="dark" />,
  };
}
