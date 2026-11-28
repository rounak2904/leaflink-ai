export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          dataset_complete: boolean
          id: string
          updated_at: string
        }
        Insert: {
          dataset_complete?: boolean
          id: string
          updated_at?: string
        }
        Update: {
          dataset_complete?: boolean
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      approved_pesticides: {
        Row: {
          active_ingredient: string
          formulation: string
          id: number
          is_combination: boolean
          is_demo: boolean
          source_page: number | null
          strength: string
          waiting_period_days: number | null
        }
        Insert: {
          active_ingredient: string
          formulation?: string
          id?: number
          is_combination?: boolean
          is_demo?: boolean
          source_page?: number | null
          strength?: string
          waiting_period_days?: number | null
        }
        Update: {
          active_ingredient?: string
          formulation?: string
          id?: number
          is_combination?: boolean
          is_demo?: boolean
          source_page?: number | null
          strength?: string
          waiting_period_days?: number | null
        }
        Relationships: []
      }
      enquiries: {
        Row: {
          buyer_name: string
          company: string | null
          created_at: string
          id: string
          kg: number
          lot_id: string
          message: string
          phone: string
          status: string
        }
        Insert: {
          buyer_name: string
          company?: string | null
          created_at?: string
          id?: string
          kg: number
          lot_id: string
          message: string
          phone: string
          status?: string
        }
        Update: {
          buyer_name?: string
          company?: string | null
          created_at?: string
          id?: string
          kg?: number
          lot_id?: string
          message?: string
          phone?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "enquiries_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "lots"
            referencedColumns: ["id"]
          },
        ]
      }
      growers: {
        Row: {
          created_at: string
          first_name: string
          id: string
          is_demo: boolean
          language: string
          village: string
        }
        Insert: {
          created_at?: string
          first_name: string
          id?: string
          is_demo?: boolean
          language?: string
          village: string
        }
        Update: {
          created_at?: string
          first_name?: string
          id?: string
          is_demo?: boolean
          language?: string
          village?: string
        }
        Relationships: []
      }
      lots: {
        Row: {
          created_at: string
          grade: string
          grower_id: string
          id: string
          kg: number
          plot_id: string
          price_per_kg: number
          ready_on: string
        }
        Insert: {
          created_at?: string
          grade: string
          grower_id: string
          id?: string
          kg: number
          plot_id: string
          price_per_kg: number
          ready_on: string
        }
        Update: {
          created_at?: string
          grade?: string
          grower_id?: string
          id?: string
          kg?: number
          plot_id?: string
          price_per_kg?: number
          ready_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "lots_grower_id_fkey"
            columns: ["grower_id"]
            isOneToOne: false
            referencedRelation: "growers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lots_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "plots"
            referencedColumns: ["id"]
          },
        ]
      }
      plots: {
        Row: {
          created_at: string
          grower_id: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          grower_id: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          grower_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "plots_grower_id_fkey"
            columns: ["grower_id"]
            isOneToOne: false
            referencedRelation: "growers"
            referencedColumns: ["id"]
          },
        ]
      }
      sprays: {
        Row: {
          active_ingredient: string
          confidence: number | null
          created_at: string
          grower_id: string
          id: string
          plot_id: string
          product_name: string
          provider: string
          sprayed_on: string
          verdict: string
        }
        Insert: {
          active_ingredient: string
          confidence?: number | null
          created_at?: string
          grower_id: string
          id?: string
          plot_id: string
          product_name: string
          provider?: string
          sprayed_on: string
          verdict: string
        }
        Update: {
          active_ingredient?: string
          confidence?: number | null
          created_at?: string
          grower_id?: string
          id?: string
          plot_id?: string
          product_name?: string
          provider?: string
          sprayed_on?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprays_grower_id_fkey"
            columns: ["grower_id"]
            isOneToOne: false
            referencedRelation: "growers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprays_plot_id_fkey"
            columns: ["plot_id"]
            isOneToOne: false
            referencedRelation: "plots"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_association_metrics: { Args: never; Returns: Json }
      get_lot_enquiry_counts: {
        Args: never
        Returns: {
          enquiry_count: number
          lot_id: string
        }[]
      }
      replace_approved_pesticides: {
        Args: { p_dataset_complete: boolean; p_rows: Json }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
