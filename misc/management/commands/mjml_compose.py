import os
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.template import Template, TemplateSyntaxError
from django.template.utils import get_app_template_dirs


def process_mj_includes(mjml_content, base_path):
    """
    Recursively processes all <mj-include> tags
    """

    include_pattern = re.compile(r'<mj-include path=["\']([^"\']+)["\']\s*/?>')

    def replace_match(match):
        # Properly resolve relative paths like ../../../templates/emails/email_top.mjml
        include_path = os.path.normpath(os.path.join(base_path, match.group(1)))
        if os.path.exists(include_path):
            with open(include_path, "r") as file:
                include_content = file.read()
            return process_mj_includes(include_content, os.path.dirname(include_path))
        else:
            raise FileNotFoundError(f"Included file {include_path} not found.")

    while include_pattern.search(mjml_content):
        mjml_content = include_pattern.sub(replace_match, mjml_content)

    return mjml_content


def mjml_render(mjml_content: str) -> str:
    result = subprocess.run(
        ["mjml", "-i", "-s"],
        input=mjml_content,
        capture_output=True,
        encoding="utf-8",
    )

    # mjml reports some template errors on stderr with a zero exit code
    if result.returncode or result.stderr:
        raise CommandError(f"mjml failed: {result.stderr}")

    return result.stdout


class Command(BaseCommand):
    help = "Composes MJML files to HTML"

    @classmethod
    def get_template_paths(cls):
        template_dirs = []

        for path in get_app_template_dirs("templates"):
            path = str(path)

            if path.startswith(str(settings.BASE_DIR)):
                template_dirs.append(path)

        return template_dirs

    def handle(self, *args, **options):
        mjml_paths = []

        for templates_path in self.get_template_paths():
            if not os.path.exists(templates_path):
                continue

            for root, _, files in os.walk(templates_path):
                for file in sorted(files):
                    if file.endswith(".mjml"):
                        mjml_paths.append(os.path.join(root, file))

        # Guards against the image being built with the templates missing, which
        # would otherwise only surface when an email fails to send.
        if not mjml_paths:
            raise CommandError("No .mjml templates found in any app template dir.")

        # Each template starts its own node process, which is most of the work
        with ThreadPoolExecutor(os.cpu_count()) as pool:
            list(pool.map(self.convert_mjml_to_html, mjml_paths))

        self.stdout.write(
            self.style.SUCCESS(f"Composed {len(mjml_paths)} email templates")
        )

    def convert_mjml_to_html(self, mjml_file_path):
        with open(mjml_file_path, "r") as mjml_file:
            mjml_content = mjml_file.read()

        try:
            # Compiling final mjml file after processing mj-include
            mjml_content = process_mj_includes(
                mjml_content, os.path.dirname(mjml_file_path)
            )
            html_content = mjml_render(mjml_content)
        except (CommandError, FileNotFoundError) as e:
            raise CommandError(f"{mjml_file_path}: {e}") from e

        if not html_content:
            raise CommandError(f"{mjml_file_path}: mjml produced no output")

        html_file_path = mjml_file_path.replace(".mjml", ".html")
        with open(html_file_path, "w") as html_file:
            html_file.write(html_content)

        # MJML does not preserve Django tags placed outside of ending tags, so a
        # valid .mjml file can still compile to a broken template. Parsing here
        # fails the build rather than the email send.
        try:
            Template(html_content)
        except TemplateSyntaxError as e:
            raise CommandError(
                f"{html_file_path} is not a valid Django template: {e}"
            ) from e

        self.stdout.write(
            f"Converted {os.path.relpath(mjml_file_path, settings.BASE_DIR)}"
        )
