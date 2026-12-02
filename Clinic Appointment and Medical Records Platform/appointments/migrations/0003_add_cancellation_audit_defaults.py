from django.db import migrations, models


def add_missing_cancellation_columns(apps, schema_editor):
    Appointment = apps.get_model('appointments', 'Appointment')
    table_name = Appointment._meta.db_table

    with schema_editor.connection.cursor() as cursor:
        existing_columns = {
            column.name
            for column in schema_editor.connection.introspection.get_table_description(
                cursor,
                table_name,
            )
        }

    fields = (
        models.CharField(
            max_length=20,
            blank=True,
            default='',
        ),
        models.TextField(
            blank=True,
            default='',
        ),
    )
    for field_name, field in zip(
        ('cancellation_actor_role', 'cancellation_reason'),
        fields,
    ):
        if field_name not in existing_columns:
            field.set_attributes_from_name(field_name)
            field.model = Appointment
            schema_editor.add_field(Appointment, field)


class Migration(migrations.Migration):

    dependencies = [
        ('appointments', '0002_remove_appointment_prevent_double_booking_and_more'),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[
                migrations.RunPython(
                    add_missing_cancellation_columns,
                    migrations.RunPython.noop,
                ),
            ],
            state_operations=[
                migrations.AddField(
                    model_name='appointment',
                    name='cancellation_actor_role',
                    field=models.CharField(
                        blank=True,
                        default='',
                        max_length=20,
                    ),
                ),
                migrations.AddField(
                    model_name='appointment',
                    name='cancellation_reason',
                    field=models.TextField(
                        blank=True,
                        default='',
                    ),
                ),
            ],
        ),
    ]
