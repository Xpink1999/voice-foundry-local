[简体中文](WEBUI.md) | **English** | [日本語](WEBUI.ja.md) | [한국어](WEBUI.ko.md)

# WebUI guide

[Back to README](../README.en.md) · [Installation](INSTALL.en.md)

Screenshots use an empty installation or synthetic test data. They contain no user files or real recordings.

The interface language applies to system defaults, processing progress and validation messages. Filenames, voice names, scripts, transcripts and custom authorization records remain in their original language.

![Generate audio in the light theme](images/studio-en.jpg)

## Find a workspace

| Workspace | Use it for |
| --- | --- |
| Voice Studio | Single Script, Multi-Role Batch, Long-form Book |
| Voice Lab | Voice library, Create voice, Design a voice from text, Reference clips, Audio processing |
| Review & Delivery | Job Queue, Audition & Review, Exports |
| Projects & Trash | Projects and asset management |
| Models & settings | Model status, runtime settings and backups |

On narrow screens, open the top-left menu. Switch between subpages at the top of each workspace.

## Generate a line

1. In Generate, enter text. Title, project and speech language are optional.
2. Choose a saved voice or describe a voice and its delivery. You can design a voice without a recording.
3. Expand Generation options for candidate count or a fixed seed. When references exist, Reference & cloning lets you select a clip and mode. Hi-Fi needs an accurate, corrected transcript and does not use extra delivery instructions.
4. Select Generate. Progress and candidates appear below the editor, ready for playback.

Pace, emotion and style are approximate controls. A successful generation still needs review.

## Listen, approve and export

Play a candidate in the studio, confirm that you listened, then approve it. Choose a format and select Export package. Download the matching ZIP when it is ready. The player at the bottom offers playback, seeking, speed and access to the review dialog. For batch review or past exports, open Review & Delivery.

Select audio to show its comparison, review and export actions. Once every selected item is approved, choose a format and Export selected approved audio. The download link appears on the same page. Advanced export settings provides sample rate, channels, naming and draft packages. Drafts carry a DRAFT label and do not change review status.

Continuous comparison plays every selected item, including selections on other pages or hidden by a filter. You can stop playback at any time. To revise a candidate, choose Adjust reference and regenerate, then select a reference, cloning mode and delivery instructions. The new candidate needs its own listening review; the original audio and review record are kept.

## Create and reuse voices

Voice Lab has five entries.

- Create voice: organize speakers and reference clips from recordings.
- Design a voice from text: generate candidates from a description.
- Audio processing: separate voices, reduce noise or remove music from an existing recording.
- Voice library: listen, edit and reuse voices; manage default and scene references.
- Reference clips: search, name and annotate clips, then set up a voice and start narration.

Candidates use one checkbox selection. After saving, create a voice, add to an existing voice, or keep clips only. Choose the default when creating a voice. Composite references require explicit same-speaker selection, checks and listening confirmation. Listening assemblies never become clone references automatically. See the [reference and narration workflow](WORKFLOW_GUIDE.en.md).

![Reference clip library](images/reference-en.jpg)


## Batch and long-form work

Use Multi-Role Batch or Long-form Book at the top of Voice Studio to carry over text and voice settings. Enter one line per row for batches and check the role preview before submitting. For long-form work, upload TXT or Markdown or paste text directly. Generate, pause and resume by chapter.

Listen, review and export chapters inside the work. Chapter reviews are separate from the regular candidate list. See [long-form narration](LONGFORM.en.md).

Pause the work, then choose Adjust reference and regenerate beside a segment. Preview a scene reference or library clip and regenerate only that segment. Hi-Fi follows the reference delivery and needs an accurate transcript; controllable cloning accepts additional delivery instructions as approximate controls. Version history and comparison keeps successful earlier takes available for listening and adoption. Regenerating or adopting a take returns the chapter to pending review. Listen and approve it again before formal export.

## Appearance, shortcuts and management

The top-right controls select interface language and theme. System follows browser or OS preferences. Interface language does not change speech language. Changing language reloads the page and keeps text drafts; reselect files and listening confirmations.

| Action | Shortcut |
| --- | --- |
| Search and switch workspaces | Ctrl / ⌘ + K |
| Submit on Generate | Ctrl / ⌘ + Enter |
| Switch voice workspace tabs | Left/Right arrows, Home, End |
| Close workspace search or navigation | Esc |

Archive finished tasks manually or through the automatic archive setting. Deleted items can be restored from the recycle bin. Archiving and deletion do not immediately remove original files. Expand model details or installation/runtime details in Models & settings when needed. See [maintenance](MAINTENANCE.en.md) for backups and stopping the service.

<details>
<summary>Dark theme and narrow layout</summary>

![Dark generation workspace](images/studio-dark-en.jpg)

<img src="images/reference-mobile-en.jpg" alt="Reference workspace on a narrow screen" width="390">

</details>


## Reference and narration workflow

[Reference and narration workflow](WORKFLOW_GUIDE.en.md)
