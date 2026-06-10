import { Link } from '@tiptap/extension-link';
import { RichTextEditor as MantineRTE } from '@mantine/tiptap';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect } from 'react';

interface Props {
  value: string;
  onChange: (html: string) => void;
  editable?: boolean;
}

export function RichTextEditor({ value, onChange, editable = true }: Props) {
  const editor = useEditor({
    extensions: [StarterKit, Link],
    content: value,
    editable,
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  // Keep editor in sync when the loaded requirement changes externally.
  useEffect(() => {
    if (editor && editor.getHTML() !== value) {
      editor.commands.setContent(value || '', false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);

  return (
    <MantineRTE editor={editor} style={{ minHeight: 160 }}>
      {editable && (
        <MantineRTE.Toolbar sticky>
          <MantineRTE.ControlsGroup>
            <MantineRTE.Bold />
            <MantineRTE.Italic />
            <MantineRTE.Strikethrough />
            <MantineRTE.Code />
          </MantineRTE.ControlsGroup>
          <MantineRTE.ControlsGroup>
            <MantineRTE.H2 />
            <MantineRTE.H3 />
            <MantineRTE.BulletList />
            <MantineRTE.OrderedList />
            <MantineRTE.Blockquote />
          </MantineRTE.ControlsGroup>
          <MantineRTE.ControlsGroup>
            <MantineRTE.Link />
            <MantineRTE.Unlink />
          </MantineRTE.ControlsGroup>
        </MantineRTE.Toolbar>
      )}
      <MantineRTE.Content />
    </MantineRTE>
  );
}
