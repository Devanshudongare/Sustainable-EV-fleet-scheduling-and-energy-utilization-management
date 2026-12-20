
from supabase_client import supabase

# Fetch all vehicle records
response = supabase.table("vehicles").select("*").execute()

print(response.data)
