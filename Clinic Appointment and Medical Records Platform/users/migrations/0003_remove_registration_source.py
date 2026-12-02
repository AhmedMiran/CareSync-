from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("users", "0002_alter_user_email"),
    ]

    operations = [
        migrations.RunSQL(
            sql="ALTER TABLE users_user DROP COLUMN IF EXISTS registration_source;",
            # Rollback recreates an empty nullable column; it cannot restore old values.
            reverse_sql=(
                "ALTER TABLE users_user "
                "ADD COLUMN registration_source varchar NULL;"
            ),
        ),
    ]